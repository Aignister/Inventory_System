const VARIANTS = {
  success: 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20',
  warning: 'bg-amber-500/10  text-amber-400  ring-1 ring-amber-500/20',
  danger:  'bg-red-500/10    text-red-400    ring-1 ring-red-500/20',
  info:    'bg-blue-500/10   text-blue-400   ring-1 ring-blue-500/20',
  neutral: 'bg-slate-500/10  text-slate-400  ring-1 ring-slate-500/20',
};

export const STATUS_VARIANT = {
  OK:           'success',
  LOW_STOCK:    'warning',
  OUT_OF_STOCK: 'danger',
  DRAFT:        'neutral',
  CONFIRMED:    'info',
  SHIPPED:      'info',
  DELIVERED:    'success',
  CANCELLED:    'danger',
  PENDING:      'warning',
  ACKNOWLEDGED: 'neutral',
  RESOLVED:     'success',
  CRITICAL:     'danger',
  WARNING:      'warning',
  ENTRY:        'success',
  EXIT:         'warning',
  TRANSFER:     'info',
  ADJUSTMENT:   'neutral',
  RETURN:       'warning',
  ACCEPTED:     'success',
  REJECTED:     'danger',
  IGNORED:      'neutral',
};

export const STATUS_LABEL = {
  OK:           'OK',
  LOW_STOCK:    'Stock bajo',
  OUT_OF_STOCK: 'Sin stock',
  DRAFT:        'Borrador',
  CONFIRMED:    'Confirmada',
  SHIPPED:      'Enviada',
  DELIVERED:    'Entregada',
  CANCELLED:    'Cancelada',
  PENDING:      'Pendiente',
  ACKNOWLEDGED: 'Atendida',
  RESOLVED:     'Resuelta',
  CRITICAL:     'Crítico',
  WARNING:      'Alerta',
  ENTRY:        'Entrada',
  EXIT:         'Salida',
  TRANSFER:     'Transferencia',
  ADJUSTMENT:   'Ajuste',
  RETURN:       'Devolución',
  ACCEPTED:     'Aceptada',
  REJECTED:     'Rechazada',
  IGNORED:      'Ignorada',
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