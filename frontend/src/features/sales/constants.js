export const CHANNEL_LABELS = {
  DIRECT: 'Directo',
  ONLINE: 'En línea',
  DISTRIBUTOR: 'Distribuidor',
  RETAIL: 'Mostrador',
};

export const CHANNEL_OPTIONS = Object.entries(CHANNEL_LABELS).map(([value, label]) => ({ value, label }));

export const SEGMENT_LABELS = {
  GENERAL: 'General',
  CORPORATE: 'Corporativo',
  CONSUMER: 'Consumidor',
  DISTRIBUTOR: 'Distribuidor',
  HOME_OFFICE: 'Home office',
};

export const SEGMENT_OPTIONS = Object.entries(SEGMENT_LABELS).map(([value, label]) => ({ value, label }));

export const RETURN_REASON_OPTIONS = [
  { value: 'CUSTOMER_REQUEST', label: 'Solicitud del cliente' },
  { value: 'DAMAGED', label: 'Producto dañado (se da de baja)' },
  { value: 'OTHER', label: 'Otro' },
];

export const STATUS_OPTIONS = [
  { value: '', label: 'Todos los estados' },
  { value: 'DRAFT', label: 'Borrador' },
  { value: 'CONFIRMED', label: 'Confirmada' },
  { value: 'PARTIALLY_SHIPPED', label: 'Envío parcial' },
  { value: 'SHIPPED', label: 'Enviada' },
  { value: 'DELIVERED', label: 'Entregada' },
  { value: 'CANCELLED', label: 'Cancelada' },
];
