export const ALERT_TYPE_LABELS = {
  OUT_OF_STOCK:   'Sin stock',
  LOW_STOCK:      'Stock bajo',
  OVERSTOCK:      'Sobrestock',
  SLOW_MOVING:    'Sin rotación',
  WAREHOUSE_FULL: 'Almacén lleno',
  ORDER_LATE:     'Orden atrasada',
  PURCHASE_LATE:  'Compra atrasada',
  STOCKOUT_RISK:  'Riesgo de desabasto',
  REORDER_REVIEW: 'Revisar punto de reorden',
  CUSTOM:         'Regla propia',
};

export const ENTITY_LABELS = {
  PRODUCT:     'Producto',
  MATERIAL:    'Material',
  WAREHOUSE:   'Almacén',
  SALES_ORDER: 'Orden de venta',
  PURCHASE_ORDER: 'Orden de compra',
};

export const ENTITY_PLURALS = { PRODUCT: 'productos', MATERIAL: 'materiales', WAREHOUSE: 'almacenes' };

export const entityPath = (type, id) => ({
  PRODUCT:     `/products/${id}`,
  MATERIAL:    `/materials/${id}`,
  WAREHOUSE:   `/warehouses/${id}`,
  SALES_ORDER: `/sales/${id}`,
  PURCHASE_ORDER: `/purchasing/${id}`,
}[type]);

export const SEVERITY_OPTIONS = [
  { value: 'INFO',     label: 'Informativa' },
  { value: 'WARNING',  label: 'Alerta' },
  { value: 'CRITICAL', label: 'Crítica' },
];

export const AUTOMATIC_RULES = [
  { type: 'OUT_OF_STOCK', severity: 'CRITICAL', text: 'Existencia en cero de un producto o material con punto de reorden definido.' },
  { type: 'LOW_STOCK', severity: 'WARNING', text: 'Stock disponible igual o menor al punto de reorden. Sugiere cuánto producir o comprar y a qué proveedor; si ya hay una compra en camino que cubre el reorden, no se emite.' },
  { type: 'OVERSTOCK', severity: 'INFO', text: 'Existencia mayor al punto de reorden + 2 × la cantidad de reorden.' },
  { type: 'SLOW_MOVING', severity: 'INFO', text: 'Con existencia pero sin salidas (productos) o consumo (materiales) en más de 60 días.' },
  { type: 'STOCKOUT_RISK', severity: 'WARNING', text: 'Según el pronóstico de demanda del modelo de ML, 30 % o más de probabilidad de quedarse sin existencias antes de que llegue un pedido nuevo (tiempo de entrega), aunque el stock siga por encima del punto de reorden. Se recalcula con el stock actual; no se emite si ya hay alerta de stock bajo o sin stock.' },
  { type: 'REORDER_REVIEW', severity: 'INFO', text: 'Punto de reorden muy por debajo (alerta) o muy por encima (informativa) del que sugiere el pronóstico: demanda esperada durante el tiempo de entrega + stock de seguridad al 95 %.' },
  { type: 'WAREHOUSE_FULL', severity: 'WARNING', text: 'Ocupación del almacén sobre su umbral de alerta (crítica si supera el umbral crítico). Los umbrales se configuran en cada almacén.' },
  { type: 'ORDER_LATE', severity: 'WARNING', text: 'Orden confirmada o con envío parcial cuya fecha prometida ya venció.' },
  { type: 'PURCHASE_LATE', severity: 'WARNING', text: 'Compra enviada al proveedor (o con recepción parcial) cuya fecha esperada ya venció.' },
];
