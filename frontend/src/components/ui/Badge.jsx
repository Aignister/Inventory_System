const VARIANTS = {
  success: 'bg-success/10 text-success ring-1 ring-success/25',
  warning: 'bg-warning/10 text-warning ring-1 ring-warning/25',
  danger:  'bg-danger/10  text-danger  ring-1 ring-danger/25',
  info:    'bg-info/10    text-info    ring-1 ring-info/25',
  neutral: 'bg-text-secondary/10 text-text-secondary ring-1 ring-text-secondary/25',
};

export const STATUS_VARIANT = {
  OK:                 'success',
  LOW_STOCK:          'warning',
  OUT_OF_STOCK:       'danger',
  OVERSTOCK:          'info',
  DRAFT:              'neutral',
  CONFIRMED:          'info',
  PARTIALLY_SHIPPED:  'warning',
  SHIPPED:            'info',
  ORDERED:            'info',
  PARTIALLY_RECEIVED: 'warning',
  RECEIVED:           'success',
  DELIVERED:          'success',
  CANCELLED:          'danger',
  PENDING:            'warning',
  ACKNOWLEDGED:       'neutral',
  RESOLVED:           'success',
  CRITICAL:           'danger',
  WARNING:            'warning',
  INFO:               'info',
  RECEIPT:            'success',
  ISSUE:              'warning',
  TRANSFER:           'info',
  ADJUSTMENT_IN:      'neutral',
  ADJUSTMENT_OUT:     'neutral',
  RETURN_CUSTOMER:    'info',
  RETURN_SUPPLIER:    'warning',
  ACCEPTED:           'success',
  REJECTED:           'danger',
  IGNORED:            'neutral',
  EXPIRED:            'neutral',
};

export const STATUS_LABEL = {
  OK:                 'OK',
  LOW_STOCK:          'Stock bajo',
  OUT_OF_STOCK:       'Sin stock',
  OVERSTOCK:          'Sobrestock',
  DRAFT:              'Borrador',
  CONFIRMED:          'Confirmada',
  PARTIALLY_SHIPPED:  'Envío parcial',
  SHIPPED:            'Enviada',
  ORDERED:            'Pedida',
  PARTIALLY_RECEIVED: 'Recepción parcial',
  RECEIVED:           'Recibida',
  DELIVERED:          'Entregada',
  CANCELLED:          'Cancelada',
  PENDING:            'Pendiente',
  ACKNOWLEDGED:       'Atendida',
  RESOLVED:           'Resuelta',
  CRITICAL:           'Crítica',
  WARNING:            'Alerta',
  INFO:               'Informativa',
  RECEIPT:            'Entrada',
  ISSUE:              'Salida',
  TRANSFER:           'Transferencia',
  ADJUSTMENT_IN:      'Ajuste (+)',
  ADJUSTMENT_OUT:     'Ajuste (−)',
  RETURN_CUSTOMER:    'Devolución de cliente',
  RETURN_SUPPLIER:    'Devolución a proveedor',
  ACCEPTED:           'Aceptada',
  REJECTED:           'Rechazada',
  IGNORED:            'Ignorada',
  EXPIRED:            'Reemplazada',
};

const Badge = ({ status, variant, label, className = '' }) => {
  const resolvedVariant = variant || STATUS_VARIANT[status] || 'neutral';
  const resolvedLabel   = label   || STATUS_LABEL[status]   || status;

  return (
    <span className={`
      inline-flex items-center px-2 py-0.5 rounded
      text-xs font-medium tracking-wide
      ${VARIANTS[resolvedVariant]} ${className}
    `}>
      {resolvedLabel}
    </span>
  );
};

export default Badge;