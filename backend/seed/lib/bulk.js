// Inserción masiva: manda las filas como JSON y las expande en el servidor (mucho más rápido que un INSERT por fila).
// columns: { nombre: 'tipo_sql' }
const bulkInsert = async (client, table, columns, rows, chunk = 4000) => {
  if (rows.length === 0) return;
  const names = Object.keys(columns);
  const defs = names.map((n) => `${n} ${columns[n]}`).join(', ');
  const sql = `INSERT INTO ${table} (${names.join(', ')}) SELECT ${names.join(', ')} FROM jsonb_to_recordset($1::jsonb) AS x(${defs})`;
  for (let i = 0; i < rows.length; i += chunk) {
    await client.query(sql, [JSON.stringify(rows.slice(i, i + chunk))]);
  }
};

module.exports = { bulkInsert };
