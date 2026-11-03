const REC_TYPES = {
  PURCHASE:             'Comprar material',
  PRODUCTION:           'Producir',
  ADJUST_REORDER_POINT: 'Ajustar punto de reorden',
  REDUCE_STOCK:         'Frenar reposición (sobrestock)',
};
const PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'];
const REC_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'IGNORED', 'EXPIRED'];

const AI_MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
const AI_EFFORT = process.env.AI_EFFORT || 'low';
const AI_MAX_RECOMMENDATIONS = Number.parseInt(process.env.AI_MAX_RECOMMENDATIONS || '12', 10);
const AI_TIMEOUT_MS = 2 * 60 * 1000;
const REC_TTL_DAYS = 7;
const OVERSTOCK_COVER_DAYS = 30;

const PRICING = {
  'claude-opus-5-5':   { input: 4.00, output: 20.00 },
  'claude-sonnet-5-5': { input: 2.00, output: 10.00 },
  'claude-haiku-5-5':  { input: 0.10, output: 0.50 },
};

module.exports = {
  REC_TYPES, PRIORITIES, REC_STATUSES,
  AI_MODEL, AI_EFFORT, AI_MAX_RECOMMENDATIONS, AI_TIMEOUT_MS, REC_TTL_DAYS, OVERSTOCK_COVER_DAYS, PRICING,
};
