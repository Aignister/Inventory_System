export const ALERT_TYPE_LABELS = {
  OUT_OF_STOCK:   'Sin stock',
  LOW_STOCK:      'Stock bajo',
  OVERSTOCK:      'Sobrestock',
  SLOW_MOVING:    'Sin rotación',
  WAREHOUSE_FULL: 'Almacén lleno',
  ORDER_LATE:     'Orden atrasada',
  CUSTOM:         'Regla propia',
};

export const ENTITY_LABELS = {
  PRODUCT:     'Producto',
  MATERIAL:    'Material',
  WAREHOUSE:   'Almacén',
  SALES_ORDER: 'Orden de venta',
};

export const ENTITY_PLURALS = { PRODUCT: 'productos', MATERIAL: 'materiales', WAREHOUSE: 'almacenes' };

export const entityPath = (type, id) => ({
  PRODUCT:     `/products/${id}`,
  MATERIAL:    `/materials/${id}`,
  WAREHOUSE:   `/warehouses/${id}`,
  SALES_ORDER: `/sales/${id}`,
}[type]);

export const SEVERITY_OPTIONS = [
  { value: 'INFO',     label: 'Informativa' },
  { value: 'WARNING',  label: 'Alerta' },
  { value: 'CRITICAL', label: 'Crítica' },
];

export const AUTOMATIC_RULES = [
  { type: 'OUT_OF_STOCK', severity: 'CRITICAL', text: 'Existencia en cero de un producto o material con punto de reorden definido.' },
  { type: 'LOW_STOCK', severity: 'WARNING', text: 'Stock disponible igual o menor al punto de reorden. Sugiere cuánto producir o comprar y a qué proveedor.' },
  { type: 'OVERSTOCK', severity: 'INFO', text: 'Existencia mayor al punto de reorden + 2 × la cantidad de reorden.' },
  { type: 'SLOW_MOVING', severity: 'INFO', text: 'Con existencia pero sin salidas (productos) o consumo (materiales) en más de 60 días.' },
  { type: 'WAREHOUSE_FULL', severity: 'WARNING', text: 'Ocupación del almacén sobre su umbral de alerta (crítica si supera el umbral crítico). Los umbrales se configuran en cada almacén.' },
  { type: 'ORDER_LATE', severity: 'WARNING', text: 'Orden confirmada o con envío parcial cuya fecha prometida ya venció.' },
];
