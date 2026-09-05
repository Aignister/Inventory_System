const { checkWarehouseThresholds, insertAlertIfNotRecent } = require('../queries/alerts.queries');

const checkAndCreateAlerts = async () => {
  try {
    const warehouses = await checkWarehouseThresholds();

    for (const w of warehouses) {
      const isCritical = w.status === 'CRITICAL';
      await insertAlertIfNotRecent({
        entity_id:       w.warehouse_id,
        warehouse_id:    w.warehouse_id,
        severity:        isCritical ? 'CRITICAL' : 'WARNING',
        title:           `Almacen ${w.code} al ${w.occupancy_pct}% de capacidad`,
        message:         `El almacén "${w.name}" ha superado el umbral de ${
                           isCritical ? w.critical_threshold_pct : w.alert_threshold_pct
                         }% de ocupacion. Nivel actual: ${w.occupancy_pct}%.`,
        metric_value:    w.occupancy_pct,
        threshold_value: isCritical ? w.critical_threshold_pct : w.alert_threshold_pct,
      });
    }

    if (warehouses.length > 0) {
      console.log(`Alertas verificadas: ${warehouses.length} almacen(es) sobre umbral`);
    }
  } catch (err) {
    console.error('Error en servicio de alertas:', err.message);
  }
};

const startAlertService = () => {
  console.log('Servicio de alertas iniciado (cada 5 minutos)');
  checkAndCreateAlerts();
  setInterval(checkAndCreateAlerts, 5 * 60 * 1000);
};

module.exports = { startAlertService };