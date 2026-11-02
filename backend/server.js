const express = require('express');
const cors    = require('cors');
require('dotenv').config();

const pool                  = require('./src/config/db');
const { startAlertService, requestEvaluation } = require('./src/services/alert.service');
const { startSnapshotService } = require('./src/services/snapshot.service');
const { startMlScheduler } = require('./src/services/ml.service');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
  origin:      process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
  exposedHeaders: ['Content-Disposition'],
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const ALERT_RELEVANT = /^\/(products|materials|warehouses|movements|sales|purchasing)(\/|$)|^\/alerts\/rules/;
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && ALERT_RELEVANT.test(req.path)) {
    res.on('finish', () => { if (res.statusCode < 400) requestEvaluation(); });
  }
  next();
});

app.use('/api/auth',       require('./src/routes/auth.routes'));
app.use('/api/users',      require('./src/routes/users.routes'));
app.use('/api/products',   require('./src/routes/products.routes'));
app.use('/api/materials',  require('./src/routes/materials.routes'));
app.use('/api/warehouses', require('./src/routes/warehouses.routes'));
app.use('/api/movements',  require('./src/routes/movements.routes'));
app.use('/api/sales',      require('./src/routes/sales.routes'));
app.use('/api/purchasing', require('./src/routes/purchasing.routes'));
app.use('/api/alerts',     require('./src/routes/alerts.routes'));
app.use('/api/dashboard',  require('./src/routes/dashboard.routes'));
app.use('/api/ml',         require('./src/routes/ml.routes'));
app.use('/api/ai',         require('./src/routes/ai.routes'));

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS time');
    res.json({ status: 'ok', db: 'connected', timestamp: result.rows[0].time });
  } catch (err) {
    res.status(503).json({ status: 'error', db: 'disconnected', message: err.message });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.url}` });
});

app.use((err, req, res, next) => {
  console.error('Error no manejado:', err.message);
  res.status(err.status || 500).json({
    error: err.message || 'Error interno del servidor',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

app.listen(PORT, () => {
  console.log(`   Servidor corriendo en http://localhost:${PORT}`);
  console.log(`   Entorno: ${process.env.NODE_ENV || 'development'}`);
  console.log(`   Health check: http://localhost:${PORT}/api/health`);
  startAlertService();
  if (process.env.SNAPSHOTS_DISABLED !== '1') startSnapshotService();
  startMlScheduler();
});