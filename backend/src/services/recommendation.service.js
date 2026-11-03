const aiQ = require('../queries/ai.queries');
const { getReorderSuggestions, getOnOrderByMaterial } = require('../queries/purchasing.queries');
const { STOCKOUT_ALERT, OVERSTOCK_ALERT, ROP_LOW, ROP_HIGH } = require('../constants/ml');
const { REC_TYPES, OVERSTOCK_COVER_DAYS } = require('../constants/ai');
const { stockoutRisk } = require('../utils/forecastRisk');

const num = (v) => (v == null ? null : Number(v));
const r2 = (v) => (v == null ? null : Math.round(Number(v) * 100) / 100);
const fmt = (v) => Number(v ?? 0).toLocaleString('es-MX', { maximumFractionDigits: 2 });
const CLASS_WEIGHT = { A: 20, B: 10, C: 0 };

const replenishQty = (position, rop, mlRop, reorderQty) => {
  const target = Math.max(rop, mlRop);
  const step = reorderQty > 0 ? reorderQty : (rop || Math.ceil(mlRop) || 1);
  return step * Math.max(1, Math.ceil((target - position + 1) / step));
};

const baseFacts = (it, extra) => ({
  sku: it.sku, nombre: it.name, unidad: it.unit,
  clase_abc: it.abc_class, clase_xyz: it.xyz_class,
  demanda_diaria: r2(it.avg_daily_demand),
  pronostico_7d: r2(it.forecast_7d),
  pronostico_30d: r2(it.forecast_30d), pronostico_30d_min: r2(it.forecast_30d_low), pronostico_30d_max: r2(it.forecast_30d_high),
  existencia: r2(it.on_hand), disponible: r2(it.available),
  tiempo_entrega_dias: num(it.lead_time_days),
  punto_reorden_actual: num(it.reorder_point), punto_reorden_sugerido: r2(it.suggested_reorder_point),
  stock_seguridad_sugerido: r2(it.suggested_safety_stock),
  dias_cobertura: Number(it.avg_daily_demand) > 0 ? r2(Number(it.available) / Number(it.avg_daily_demand)) : null,
  dias_sin_salidas: num(it.days_idle),
  ...extra,
});

const candidate = (it, kind, recType, priority, score, facts, action) => ({
  key: `${recType}:${kind}:${it.id}`,
  rec_type: recType, kind, run_id: it.run_id,
  product_id: kind === 'PRODUCT' ? it.id : null, material_id: kind === 'MATERIAL' ? it.id : null,
  confidence: num(it.confidence_score) ?? 0.5,
  priority, score, facts, action,
});

const itemCandidates = (kind, it, extras) => {
  const out = [];
  const isProduct = kind === 'PRODUCT';
  const rop = Number(it.reorder_point);
  const mlRop = Number(it.suggested_reorder_point);
  const onOrder = extras.onOrder || 0;
  const position = Number(it.available) + onOrder;
  const risk = stockoutRisk(position, it);
  const overRisk = Number(it.overstock_risk);
  const weight = CLASS_WEIGHT[it.abc_class] || 0;
  const facts = (more) => baseFacts(it, { en_camino: onOrder ? r2(onOrder) : 0, posicion: r2(position), riesgo_desabasto_pct: Math.round(risk * 100), riesgo_sobrestock_pct: Math.round(overRisk * 100), ...more });

  const belowRop = rop > 0 && position <= rop;
  if (belowRop || risk >= STOCKOUT_ALERT) {
    const priority = Number(it.on_hand) <= 0 || risk >= 0.7 ? 'HIGH' : 'MEDIUM';
    const motive = belowRop ? 'PUNTO_DE_REORDEN' : 'PRONOSTICO';
    if (isProduct) {
      const qty = replenishQty(position, rop, mlRop, Number(it.reorder_quantity));
      const shortages = extras.bom
        .map((b) => ({ sku: b.sku, nombre: b.name, unidad: b.unit, necesario: r2(qty * Number(b.quantity_required)), disponible: r2(b.available) }))
        .filter((b) => b.necesario > b.disponible);
      out.push(candidate(it, kind, 'PRODUCTION', priority, risk * 100 + weight + 30,
        facts({ motivo: motive }),
        { quantity: qty, unit: it.unit, motive, material_shortages: shortages }));
    } else if (extras.purchase) {
      const p = extras.purchase;
      out.push(candidate(it, kind, 'PURCHASE', priority, risk * 100 + weight + 30,
        facts({ motivo: motive, proveedor: p.supplier_name || null, costo_unitario: r2(p.unit_cost) }),
        { quantity: p.suggested_quantity, unit: it.unit, motive, supplier_id: p.supplier_id, supplier_name: p.supplier_name || null, unit_cost: r2(p.unit_cost), estimated_cost: r2(p.estimated_cost) }));
    }
  } else if (overRisk >= OVERSTOCK_ALERT) {
    const keep = Math.ceil(mlRop + Number(it.avg_daily_demand) * OVERSTOCK_COVER_DAYS);
    const excess = Math.max(0, Math.floor(Number(it.on_hand) - keep));
    if (excess > 0) {
      out.push(candidate(it, kind, 'REDUCE_STOCK', 'LOW', overRisk * 50 + weight,
        facts({ nivel_objetivo: keep, excedente: excess, valor_excedente: r2(excess * Number(it.unit_cost)) }),
        { pause: isProduct ? 'PRODUCTION' : 'PURCHASE', excess_quantity: excess, unit: it.unit, target_level: keep, excess_value: r2(excess * Number(it.unit_cost)) }));
    }
  }

  const low = rop < ROP_LOW.factor * mlRop - ROP_LOW.slack;
  const high = rop > ROP_HIGH.factor * mlRop + ROP_HIGH.slack;
  if (low || high) {
    const newRop = Math.ceil(mlRop);
    out.push(candidate(it, kind, 'ADJUST_REORDER_POINT', low ? 'MEDIUM' : 'LOW', (low ? 40 : 10) + weight,
      facts({ direccion: low ? 'SUBIR' : 'BAJAR' }),
      { current_reorder_point: rop, new_reorder_point: newRop, direction: low ? 'UP' : 'DOWN' }));
  }
  return out;
};

const buildCandidates = async () => {
  const [products, materials, bom, purchases, onOrder] = await Promise.all([
    aiQ.getItemsWithForecast('product'), aiQ.getItemsWithForecast('material'),
    aiQ.getBomAvailability(), getReorderSuggestions(), getOnOrderByMaterial(),
  ]);
  const bomBy = new Map();
  for (const b of bom) bomBy.set(b.product_id, [...(bomBy.get(b.product_id) || []), b]);
  const purchaseBy = new Map(purchases.map((p) => [p.material_id, p]));
  const onOrderBy = new Map(onOrder.map((o) => [o.material_id, Number(o.on_order)]));

  const all = [
    ...products.flatMap((p) => itemCandidates('PRODUCT', p, { bom: bomBy.get(p.id) || [] })),
    ...materials.flatMap((m) => itemCandidates('MATERIAL', m, { purchase: purchaseBy.get(m.id), onOrder: onOrderBy.get(m.id) || 0 })),
  ];
  return {
    mlRunId: products[0]?.run_id || materials[0]?.run_id || null,
    asOf: products[0]?.as_of_date || materials[0]?.as_of_date || null,
    candidates: all.sort((a, b) => b.score - a.score),
  };
};

const TEMPLATE_TITLES = {
  PURCHASE: (f, a) => `Comprar ${fmt(a.quantity)} ${a.unit} de ${f.nombre}`,
  PRODUCTION: (f, a) => `Producir ${fmt(a.quantity)} ${a.unit} de ${f.nombre}`,
  ADJUST_REORDER_POINT: (f, a) => `${a.direction === 'UP' ? 'Subir' : 'Bajar'} el punto de reorden de ${f.nombre} a ${fmt(a.new_reorder_point)}`,
  REDUCE_STOCK: (f, a) => `Frenar la ${a.pause === 'PRODUCTION' ? 'producción' : 'compra'} de ${f.nombre}`,
};

const templateText = (c) => {
  const f = c.facts;
  const a = c.action;
  const demand = `La demanda pronosticada es de ${fmt(f.demanda_diaria)} ${f.unidad}/día (${fmt(f.pronostico_30d)} en 30 días)`;
  switch (c.rec_type) {
    case 'PURCHASE':
    case 'PRODUCTION': {
      const why = a.motive === 'PUNTO_DE_REORDEN'
        ? `la posición (${fmt(f.posicion)} ${f.unidad}, contando lo que viene en camino) está en o bajo el punto de reorden (${fmt(f.punto_reorden_actual)})`
        : `aunque la posición (${fmt(f.posicion)} ${f.unidad}) sigue sobre el punto de reorden, hay ${f.riesgo_desabasto_pct} % de probabilidad de agotarse antes de que llegue un pedido nuevo (${fmt(f.tiempo_entrega_dias)} días)`;
      const who = a.supplier_name ? ` al proveedor ${a.supplier_name} (costo estimado: $${fmt(a.estimated_cost)})` : '';
      const lack = a.material_shortages?.length
        ? ` Atención: no alcanza el material ${a.material_shortages.map((s) => `${s.nombre} (se necesitan ${fmt(s.necesario)}, hay ${fmt(s.disponible)})`).join(', ')}.`
        : '';
      return `${demand} y ${why}. Se recomienda ${c.rec_type === 'PURCHASE' ? 'comprar' : 'producir'} ${fmt(a.quantity)} ${a.unit}${who}.${lack}`;
    }
    case 'ADJUST_REORDER_POINT':
      return a.direction === 'UP'
        ? `${demand}. El punto de reorden actual (${fmt(a.current_reorder_point)}) está muy por debajo del sugerido (${fmt(f.punto_reorden_sugerido)}: demanda durante los ${fmt(f.tiempo_entrega_dias)} días de entrega + stock de seguridad al 95 %); con el actual el pedido sale tarde. Se recomienda subirlo a ${fmt(a.new_reorder_point)}.`
        : `${demand}. El punto de reorden actual (${fmt(a.current_reorder_point)}) está muy por encima del sugerido (${fmt(f.punto_reorden_sugerido)}); se pide antes de lo necesario e inmoviliza capital. Se recomienda bajarlo a ${fmt(a.new_reorder_point)}.`;
    case 'REDUCE_STOCK':
      return `${demand}. Hay ${fmt(f.existencia)} ${f.unidad} en existencia y ${f.riesgo_sobrestock_pct} % de probabilidad de no vender ni la mitad en 90 días. Con ${fmt(a.target_level)} basta para el punto de reorden sugerido más 30 días de demanda; el excedente es de ${fmt(a.excess_quantity)} ${a.unit} (≈ $${fmt(a.excess_value)}). Se recomienda pausar la ${a.pause === 'PRODUCTION' ? 'producción' : 'compra'} hasta consumirlo.`;
    default:
      return REC_TYPES[c.rec_type] || c.rec_type;
  }
};

const templateFor = (c) => ({ title: TEMPLATE_TITLES[c.rec_type](c.facts, c.action), text: templateText(c), priority: c.priority });

const COMMON = [7, 30, 80, 90, 95, 100];
const allowedNumbers = (c) => {
  const vals = [];
  const walk = (v) => {
    if (typeof v === 'number' && Number.isFinite(v)) vals.push(v);
    else if (typeof v === 'string') vals.push(...extractNumbers(v));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(c.facts);
  walk(c.action);
  return [...vals, ...COMMON];
};

const extractNumbers = (text) => (text.match(/\d[\d,]*(?:\.\d+)?/g) || [])
  .map((s) => Number(s.replace(/,(?=\d{3}(\D|$))/g, '')))
  .filter((n) => Number.isFinite(n));

const unverifiedNumbers = (text, c) => {
  const allowed = allowedNumbers(c);
  return extractNumbers(text).filter((n) => n > 31 || !Number.isInteger(n))
    .filter((n) => !allowed.some((a) => Math.abs(n - a) <= Math.max(0.06, Math.abs(a) * 0.01) || Math.abs(n - Math.ceil(a)) < 1e-9));
};

module.exports = { buildCandidates, templateFor, unverifiedNumbers, extractNumbers };
