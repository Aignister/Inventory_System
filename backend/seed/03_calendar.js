require('dotenv').config();
const pool = require('../src/config/db');
const { buildCalendar } = require('./lib/calendar');
const { bulkInsert } = require('./lib/bulk');

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const from = parseInt(args.from || String(new Date().getFullYear() - 2), 10);
const to = parseInt(args.to || String(new Date().getFullYear() + 2), 10);

(async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM calendar_days WHERE day >= $1::date AND day <= $2::date', [`${from}-01-01`, `${to}-12-31`]);
    const rows = [...buildCalendar(from, to).values()];
    await bulkInsert(client, 'calendar_days', { day: 'date', is_holiday: 'boolean', holiday_name: 'text', event_name: 'text' }, rows);
    await client.query('COMMIT');
    console.log(`calendar_days: ${rows.length} días marcados entre ${from} y ${to}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
