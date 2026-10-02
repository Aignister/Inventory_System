const {
  getWarehouseOccupancyStatuses,
  findOpenSystemAlert,
  createSystemAlert,
  resolveAlert,
} = require('../queries/alerts.queries');

const checkAndCreateAlerts = async () => {
  try {
    const warehouses = await getWarehouseOccupancyStatuses();
    let created = 0;
    let autoResolved = 0;

    for (const w of warehouses) {
      const openAlert = await findOpenSystemAlert(w.warehouse_id);

      if (w.status === 'OK') {
        if (openAlert) {
          await resolveAlert(openAlert.alert_id);
          autoResolved++;
        }
        continue;
      }

      const severity = w.status;

      if (openAlert && openAlert.severity === severity) {
        continue;
      }

      if (openAlert && openAlert.severity !== severity) {
        await resolveAlert(openAlert.alert_id);
      }

      const isCritical = severity === 'CRITICAL';
      await createSystemAlert({
        entity_id:       w.warehouse_id,
        warehouse_id:    w.warehouse_id,
        severity,
        title:           `Almacen ${w.code} al ${w.occupancy_pct}% de capacidad`,
        message:         `El almacén "${w.name}" ha superado el umbral de ${
                           isCritical ? w.critical_threshold_pct : w.alert_threshold_pct
                         }% de ocupacion. Nivel actual: ${w.occupancy_pct}%.`,
        metric_value:    w.occupancy_pct,
        threshold_value: isCritical ? w.critical_threshold_pct : w.alert_threshold_pct,
      });
      created++;
    }

    if (created > 0 || autoResolved > 0) {
      console.log(`Alertas: ${created} creada(s), ${autoResolved} resuelta(s) automáticamente`);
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