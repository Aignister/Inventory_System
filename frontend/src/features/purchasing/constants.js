export const STATUS_OPTIONS = [
  { value: '', label: 'Todos los estados' },
  { value: 'DRAFT', label: 'Borrador' },
  { value: 'ORDERED', label: 'Pedida' },
  { value: 'PARTIALLY_RECEIVED', label: 'Recepción parcial' },
  { value: 'RECEIVED', label: 'Recibida' },
  { value: 'CANCELLED', label: 'Cancelada' },
];

export const ORIGIN_LABELS = {
  MANUAL: 'Manual',
  REORDER_ALERT: 'Sugerencia de reorden',
  AI_RECOMMENDATION: 'Recomendación de IA',
};
