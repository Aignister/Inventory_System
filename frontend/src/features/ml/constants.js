export const BASELINE_LABELS = {
  promedio_28d: 'promedio de 28 días',
  promedio_91d: 'promedio de 91 días',
  'mismo_periodo_año_pasado': 'mismo periodo del año pasado',
  tsb_intermitente: 'TSB (demanda intermitente)',
};

export const ABC_LABELS = {
  A: 'A · alto valor',
  B: 'B · valor medio',
  C: 'C · bajo valor',
};

export const XYZ_LABELS = {
  X: 'X · demanda estable',
  Y: 'Y · demanda variable',
  Z: 'Z · demanda errática',
};

export const STOCKOUT_ALERT = 0.30;
export const OVERSTOCK_ALERT = 0.50;

export const RISK_OPTIONS = [
  { value: '', label: 'Todos' },
  { value: 'stockout', label: 'Riesgo de desabasto' },
  { value: 'overstock', label: 'Riesgo de sobrestock' },
  { value: 'reorder', label: 'Punto de reorden a revisar' },
];

export const ABC_OPTIONS = [
  { value: '', label: 'Todas' },
  ...Object.entries(ABC_LABELS).map(([value, label]) => ({ value, label })),
];

export const ROP_STATUS = {
  OK:   { variant: 'success', label: 'Adecuado' },
  LOW:  { variant: 'danger',  label: 'Bajo' },
  HIGH: { variant: 'warning', label: 'Alto' },
};

export const JOB_TRIGGER_LABELS = {
  MANUAL: 'manual',
  SCHEDULED: 'programado',
  STARTUP: 'al iniciar el servidor',
};

export const pct = (v, digits = 0) => (v == null ? '—' : `${(Number(v) * 100).toFixed(digits)}%`);
export const num = (v, digits = 1) => (v == null ? '—' : Number(v).toLocaleString('es-MX', { maximumFractionDigits: digits }));
