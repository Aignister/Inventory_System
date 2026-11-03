const Anthropic = require('@anthropic-ai/sdk').default;
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const aiQ = require('../queries/ai.queries');
const { buildCandidates, templateFor, unverifiedNumbers } = require('./recommendation.service');
const {
  REC_TYPES, AI_MODEL, AI_EFFORT, AI_MAX_RECOMMENDATIONS, AI_TIMEOUT_MS, REC_TTL_DAYS, PRICING,
} = require('../constants/ai');

const isConfigured = () => !!process.env.ANTHROPIC_API_KEY;

const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-1', 'claude-sonnet-5-5'];

const SYSTEM_PROMPT = `Eres el analista de inventarios de una empresa mexicana que fabrica mobiliario de oficina. Recibes, en JSON,
recomendaciones que el sistema ya calculó a partir de un modelo de pronóstico de demanda y del inventario actual. Tu trabajo
es explicarlas a un gerente de operaciones y ordenarlas por urgencia; no decides qué hacer ni en qué cantidad.

Reglas:
- Escribe en español de México, claro y directo, sin tecnicismos de estadística.
- Usa solo cifras que aparezcan en los datos de cada caso (puedes redondearlas). No inventes cantidades, fechas, costos,
  porcentajes ni proveedores. Si un dato falta, no lo menciones.
- Cada explicación: 2 a 4 oraciones. Primero la situación (qué indica el pronóstico frente al inventario), después la acción
  recomendada con su cantidad exacta y, si existe, una advertencia (por ejemplo, materiales insuficientes para producir).
- El título: una frase corta e imperativa con la acción, máximo 90 caracteres.
- Prioridad: HIGH si hay riesgo de quedarse sin existencias pronto o ya no hay existencias; MEDIUM si conviene actuar esta
  semana; LOW si es un ajuste que puede esperar (sobrestock, punto de reorden alto). Puedes cambiar la prioridad sugerida si
  los datos lo justifican.
- Incluye todos los casos recibidos, cada uno con su "key" exacta.
- El resumen ejecutivo: 3 a 5 oraciones con el panorama general y lo más urgente.

Significado de los campos: demanda_diaria y pronostico_7d/30d vienen del modelo; pronostico_30d_min/max es el intervalo del
80 %; posicion = disponible + en_camino; riesgo_desabasto_pct es la probabilidad de agotarse antes de que llegue un pedido
nuevo (tiempo_entrega_dias); riesgo_sobrestock_pct es la probabilidad de no vender ni la mitad de la existencia en 90 días;
punto_reorden_sugerido = demanda durante la entrega + stock de seguridad al 95 %; clase_abc A = más valor; clase_xyz X =
demanda estable, Z = errática.`;

const outputSchema = (keys) => ({
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'recommendations'],
  properties: {
    summary: { type: 'string' },
    recommendations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'priority', 'title', 'explanation'],
        properties: {
          key: { type: 'string', enum: keys },
          priority: { type: 'string', enum: ['HIGH', 'MEDIUM', 'LOW'] },
          title: { type: 'string' },
          explanation: { type: 'string' },
        },
      },
    },
  },
});

const estimateCost = (model, usage) => {
  const price = PRICING[model] || PRICING[AI_MODEL];
  if (!price) return 0;
  const input = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  return (input * price.input + (usage.output_tokens || 0) * price.output) / 1e6;
};

const apiErrorMessage = (err) => {
  if (err instanceof Anthropic.AuthenticationError) return 'La clave de la API no es válida (revisa ANTHROPIC_API_KEY)';
  if (err instanceof Anthropic.PermissionDeniedError) return 'La clave no tiene permiso para usar este modelo';
  if (err instanceof Anthropic.RateLimitError) return 'Límite de uso de la API alcanzado; intenta más tarde';
  if (err instanceof Anthropic.BadRequestError) return `Solicitud rechazada por la API: ${err.message}`;
  if (err instanceof Anthropic.APIConnectionError) return 'No se pudo conectar con la API de Anthropic (¿sin internet?)';
  if (err instanceof Anthropic.APIError) return `Error de la API (${err.status}): ${err.message}`;
  return err.message;
};

const createClient = () => new Anthropic({ timeout: AI_TIMEOUT_MS, maxRetries: 2 });

// Parámetros comunes de una solicitud: modelo, esfuerzo y respaldo automático cuando el modelo lo admite.
const requestParams = (extra, model = AI_MODEL) => ({
  model,
  ...(FALLBACK_MODELS.includes(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
  ...extra,
});

const responseText = (response) => {
  if (response.stop_reason === 'refusal') throw new Error('El modelo declinó responder');
  if (response.stop_reason === 'max_tokens') throw new Error('La respuesta se cortó por exceder el límite de tokens');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  if (!text) throw new Error('La respuesta no trae texto');
  return text;
};

const writeWithAI = async (candidates, asOf, model = AI_MODEL) => {
  const client = createClient();
  const payload = {
    fecha_de_corte: asOf ? new Date(asOf).toISOString().slice(0, 10) : null,
    casos: candidates.map((c) => ({ key: c.key, tipo: REC_TYPES[c.rec_type], prioridad_sugerida: c.priority, datos: c.facts, accion: c.action })),
  };
  const response = await client.beta.messages.create(requestParams({
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    output_config: { effort: AI_EFFORT, format: { type: 'json_schema', schema: outputSchema(candidates.map((c) => c.key)) } },
    messages: [{ role: 'user', content: `Redacta las recomendaciones de estos casos:\n${JSON.stringify(payload)}` }],
  }, model));
  return { result: JSON.parse(responseText(response)), usage: response.usage, model: response.model || model };
};

const job = { status: 'IDLE', mode: null, trigger: null, started_at: null, finished_at: null, error: null, generation_id: null };
const getJob = () => ({ ...job });

const generate = async ({ trigger, userId }) => {
  const { mlRunId, asOf, candidates: all } = await buildCandidates();
  const candidates = all.slice(0, AI_MAX_RECOMMENDATIONS);
  const generation = await aiQ.createGeneration({
    mode: isConfigured() ? 'AI' : 'TEMPLATE', trigger, userId, mlRunId, model: isConfigured() ? AI_MODEL : null,
  });
  job.generation_id = generation.generation_id;
  Object.assign(generation, { n_candidates: all.length, input_tokens: 0, output_tokens: 0, cost_usd: 0, summary_text: null, error: null });

  try {
    let written = new Map();
    if (candidates.length && generation.mode === 'AI') {
      try {
        const { result, usage, model } = await writeWithAI(candidates, asOf);
        written = new Map(result.recommendations.map((r) => [r.key, r]));
        Object.assign(generation, {
          model, summary_text: result.summary, input_tokens: (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0),
          output_tokens: usage.output_tokens || 0, cost_usd: estimateCost(model, usage),
        });
      } catch (err) {
        Object.assign(generation, { mode: 'TEMPLATE', error: `IA no disponible, se usó texto de plantilla: ${apiErrorMessage(err)}` });
      }
    }
    if (!generation.summary_text) {
      generation.summary_text = candidates.length
        ? `${candidates.length} recomendación(es): ${candidates.filter((c) => c.priority === 'HIGH').length} de prioridad alta.`
        : 'Sin recomendaciones: ningún producto o material requiere acción según el pronóstico vigente.';
    }

    const recs = candidates.map((c) => {
      const ai = written.get(c.key);
      const tpl = templateFor(c);
      const text = ai ? ai.explanation : tpl.text;
      const unverified = ai ? unverifiedNumbers(`${ai.title} ${ai.explanation}`, c) : [];
      return {
        ...c, title: (ai ? ai.title : tpl.title).slice(0, 200), text, priority: ai ? ai.priority : tpl.priority,
        ttl_days: REC_TTL_DAYS,
        snapshot: { facts: c.facts, text_source: ai ? 'AI' : 'TEMPLATE', unverified_numbers: unverified, as_of: asOf },
      };
    });
    await withTransaction((client) => aiQ.saveGeneration(client, generation, recs));
    return { ...generation, n_recommendations: recs.length };
  } catch (err) {
    await aiQ.failGeneration(generation.generation_id, err.message).catch(() => {});
    throw err;
  }
};

const startGeneration = ({ trigger = 'MANUAL', userId = null } = {}) => {
  if (job.status === 'RUNNING') throw new AppError(409, 'Ya se están generando recomendaciones');
  Object.assign(job, {
    status: 'RUNNING', mode: isConfigured() ? 'AI' : 'TEMPLATE', trigger, started_at: new Date(), finished_at: null, error: null, generation_id: null,
  });
  generate({ trigger, userId })
    .then((g) => {
      Object.assign(job, { status: 'COMPLETED', mode: g.mode, finished_at: new Date(), error: g.error });
      console.log(`Recomendaciones generadas (${g.mode}): ${g.n_recommendations}${g.cost_usd ? ` · costo estimado $${g.cost_usd.toFixed(4)} USD` : ''}`);
    })
    .catch((err) => {
      Object.assign(job, { status: 'FAILED', finished_at: new Date(), error: err.message });
      console.error('Error al generar recomendaciones:', err.message);
    });
  return getJob();
};

const ping = async () => {
  if (!isConfigured()) throw new AppError(503, 'Falta ANTHROPIC_API_KEY en backend/.env');
  const client = createClient();
  try {
    const response = await client.beta.messages.create(requestParams({
      max_tokens: 1024,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'Responde únicamente con la palabra: listo' }],
    }));
    const model = response.model || AI_MODEL;
    return { ok: true, model, text: responseText(response).trim(), usage: response.usage, cost_usd: estimateCost(model, response.usage) };
  } catch (err) {
    throw new AppError(502, apiErrorMessage(err));
  }
};

const getConfig = () => ({
  configured: isConfigured(), model: AI_MODEL, effort: AI_EFFORT, max_recommendations: AI_MAX_RECOMMENDATIONS,
  autorun: process.env.AI_AUTORUN === '1',
});

module.exports = {
  startGeneration, generate, getJob, getConfig, ping, isConfigured, buildCandidates, writeWithAI, estimateCost, apiErrorMessage,
};
