const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');
const AppError = require('../utils/AppError');
const { requestEvaluation } = require('./alert.service');
const ai = require('./ai.service');

const ML_DIR = path.resolve(__dirname, '../../../ml');
const PYTHON = process.env.ML_PYTHON
  || path.join(ML_DIR, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const TIMEOUT_MS = 15 * 60 * 1000;
const LOG_LINES = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

const job = {
  status: 'IDLE',
  trigger: null,
  requested_by: null,
  started_at: null,
  finished_at: null,
  error: null,
  log: [],
};

const isAvailable = () => fs.existsSync(PYTHON);

const getJob = () => ({ ...job, log: [...job.log], available: isAvailable() });

const pushLog = (chunk) => {
  for (const line of chunk.toString('utf8').split(/\r?\n/)) {
    if (line.trim() && !/warning/i.test(line)) job.log.push(line);
  }
  if (job.log.length > LOG_LINES) job.log.splice(0, job.log.length - LOG_LINES);
};

const lastMeaningful = (lines) => [...lines].reverse().find((l) => l.trim() && !l.startsWith(' ')) || 'Error desconocido';

const startTraining = ({ trigger = 'MANUAL', userId = null } = {}) => {
  if (job.status === 'RUNNING') throw new AppError(409, 'Ya hay un entrenamiento en curso');
  if (!isAvailable()) {
    throw new AppError(503, `No se encontró el entorno de Python del ML (${path.relative(path.resolve(ML_DIR, '..'), PYTHON)}). Créalo con: cd ml; python -m venv .venv; .venv\\Scripts\\pip install -r requirements.txt`);
  }
  Object.assign(job, { status: 'RUNNING', trigger, requested_by: userId, started_at: new Date(), finished_at: null, error: null, log: [] });

  const child = spawn(PYTHON, ['-m', 'forecast.run'], {
    cwd: ML_DIR,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
    windowsHide: true,
  });
  const stderr = [];
  child.stdout.on('data', pushLog);
  child.stderr.on('data', (c) => { pushLog(c); stderr.push(...c.toString('utf8').split(/\r?\n/)); });
  const killer = setTimeout(() => child.kill(), TIMEOUT_MS);

  const finish = (ok, error) => {
    clearTimeout(killer);
    Object.assign(job, { status: ok ? 'COMPLETED' : 'FAILED', finished_at: new Date(), error: ok ? null : error });
    console.log(ok ? 'Entrenamiento de ML completado' : `Entrenamiento de ML falló: ${error}`);
    if (ok) requestEvaluation(0);
    if (ok && process.env.AI_AUTORUN === '1') {
      try { ai.startGeneration({ trigger: 'SCHEDULED' }); } catch (e) { console.error(`Recomendaciones no generadas: ${e.message}`); }
    }
  };
  child.on('error', (e) => finish(false, e.message));
  child.on('close', (code, signal) => {
    if (job.status !== 'RUNNING') return;
    if (signal) finish(false, `Se detuvo por exceder ${TIMEOUT_MS / 60000} minutos`);
    else finish(code === 0, lastMeaningful(stderr.length ? stderr : job.log));
  });
  return getJob();
};

const msUntilHour = (hour) => {
  const now = new Date();
  const next = new Date(now);
  next.setHours(hour, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next - now;
};

const runScheduled = (trigger) => {
  try {
    startTraining({ trigger });
  } catch (e) {
    console.error(`Entrenamiento programado de ML no iniciado: ${e.message}`);
  }
};

const startMlScheduler = async () => {
  if (process.env.ML_AUTORUN_DISABLED === '1') return;
  const hour = Number.parseInt(process.env.ML_SCHEDULE_HOUR || '2', 10);
  const schedule = () => {
    const t = setTimeout(() => { runScheduled('SCHEDULED'); schedule(); }, msUntilHour(hour));
    if (t.unref) t.unref();
  };
  schedule();
  console.log(`Entrenamiento de ML programado diario a las ${hour}:00${isAvailable() ? '' : ' (entorno de Python no encontrado)'}`);

  try {
    const { rows } = await pool.query(`SELECT MAX(completed_at) AS last FROM ml_model_runs WHERE status = 'COMPLETED' AND scope = 'DEMAND'`);
    const last = rows[0].last;
    if (isAvailable() && (!last || Date.now() - new Date(last).getTime() > DAY_MS)) {
      const t = setTimeout(() => runScheduled('STARTUP'), 60 * 1000);
      if (t.unref) t.unref();
      console.log('El último entrenamiento de ML tiene más de un día: se reentrenará en 1 minuto');
    }
  } catch (e) {
    console.error('No se pudo revisar el último entrenamiento de ML:', e.message);
  }
};

module.exports = { startTraining, getJob, startMlScheduler };
