const ALERT_TYPES = ['WAREHOUSE_FULL', 'OUT_OF_STOCK', 'LOW_STOCK', 'OVERSTOCK', 'SLOW_MOVING', 'ORDER_LATE', 'PURCHASE_LATE', 'CUSTOM',
                     'STOCKOUT_RISK', 'REORDER_REVIEW'];
const SEVERITIES = ['INFO', 'WARNING', 'CRITICAL'];
const OPEN_ALERT_STATUSES = ['PENDING', 'ACKNOWLEDGED'];
const OPERATORS = ['>', '>=', '<', '<=', '='];

const ENTITY_METRICS = {
  WAREHOUSE: {
    occupancy_pct:      'Ocupación (%)',
    occupied_volume_m3: 'Volumen ocupado (m³)',
  },
  PRODUCT: {
    total_stock:        'Existencia total',
    total_available:    'Stock disponible',
    days_idle:          'Días sin salidas',
    margin_pct:         'Margen bruto (%)',
  },
  MATERIAL: {
    total_stock:        'Existencia total',
    total_available:    'Stock disponible',
    days_idle:          'Días sin consumo',
  },
};

const IDLE_DAYS = 60;
const OVERSTOCK_FACTOR = 2;

module.exports = {
  ALERT_TYPES, SEVERITIES, OPEN_ALERT_STATUSES, OPERATORS, ENTITY_METRICS, IDLE_DAYS, OVERSTOCK_FACTOR,
};
