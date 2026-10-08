const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { CUSTOMER_SEGMENTS, OPEN_STATUSES } = require('../constants/sales');
const { diffFields, logChange } = require('./audit.service');

const FIELDS = [
  { key: 'name' }, { key: 'email' }, { key: 'phone' }, { key: 'segment' },
  { key: 'city' }, { key: 'state' }, { key: 'country_code' },
];
const NULLABLE = ['email', 'phone', 'city', 'state'];
const EDITABLE = FIELDS.map((f) => f.key);

const labelOf = (c) => `${c.code} — ${c.name}`;

const validate = (c) => {
  if (!c.name || !String(c.name).trim()) throw new AppError(400, 'El nombre es requerido');
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) throw new AppError(400, 'El correo electrónico no es válido');
  if (c.segment && !CUSTOMER_SEGMENTS.includes(c.segment)) throw new AppError(400, `Segmento inválido. Válidos: ${CUSTOMER_SEGMENTS.join(', ')}`);
  if (c.country_code && String(c.country_code).length !== 2) throw new AppError(400, 'El país debe ser un código de 2 letras (ej. MX)');
};

const createCustomer = async (data, userId) => {
  if (!data.code || !String(data.code).trim()) throw new AppError(400, 'El código es requerido');
  validate(data);

  return withTransaction(async (client) => {
    const r = await client.query(`
      INSERT INTO customers (customer_id, code, name, email, phone, segment, city, state, country_code)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [
      String(data.code).trim(), String(data.name).trim(), data.email || null, data.phone || null,
      data.segment || 'GENERAL', data.city || null, data.state || null, (data.country_code || 'MX').toUpperCase(),
    ]);
    const customer = r.rows[0];
    await logChange(client, {
      entityType: 'CUSTOMER', entityId: customer.customer_id, entityLabel: labelOf(customer),
      action: 'CREATE', changes: diffFields({}, customer, FIELDS), userId,
    });
    return customer;
  });
};

const updateCustomer = async (id, data, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM customers WHERE customer_id = $1::uuid FOR UPDATE`, [id]);
    const before = cur.rows[0];
    if (!before) return null;

    const merged = { ...before };
    for (const key of EDITABLE) {
      if (data[key] === undefined) continue;
      merged[key] = NULLABLE.includes(key) && (data[key] === '' || data[key] === null) ? null : data[key];
    }
    validate(merged);

    const r = await client.query(`
      UPDATE customers SET name = $1, email = $2, phone = $3, segment = $4, city = $5, state = $6, country_code = $7
      WHERE customer_id = $8::uuid RETURNING *
    `, [
      String(merged.name).trim(), merged.email || null, merged.phone || null, merged.segment || 'GENERAL',
      merged.city || null, merged.state || null, String(merged.country_code || 'MX').toUpperCase(), id,
    ]);
    const after = r.rows[0];

    const changes = diffFields(before, after, FIELDS);
    if (Object.keys(changes).length > 0) {
      await logChange(client, { entityType: 'CUSTOMER', entityId: id, entityLabel: labelOf(after), action: 'UPDATE', changes, userId });
    }
    return after;
  });
};

const setCustomerActive = async (id, isActive, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM customers WHERE customer_id = $1::uuid FOR UPDATE`, [id]);
    const customer = cur.rows[0];
    if (!customer) return null;
    if (customer.is_active === isActive) {
      throw new AppError(400, isActive ? 'El cliente ya está activo' : 'El cliente ya está desactivado');
    }

    if (!isActive) {
      const open = await client.query(
        `SELECT order_number FROM sales_orders WHERE customer_id = $1::uuid AND status = ANY($2::text[]) ORDER BY order_number`,
        [id, OPEN_STATUSES]);
      if (open.rows.length > 0) {
        const list = open.rows.slice(0, 5).map((o) => o.order_number).join(', ');
        throw new AppError(409, `No se puede desactivar: tiene ${open.rows.length} orden(es) abiertas (${list}${open.rows.length > 5 ? '…' : ''}).`);
      }
    }

    const r = await client.query(`UPDATE customers SET is_active = $2 WHERE customer_id = $1::uuid RETURNING *`, [id, isActive]);
    await logChange(client, {
      entityType: 'CUSTOMER', entityId: id, entityLabel: labelOf(customer),
      action: isActive ? 'REACTIVATE' : 'DEACTIVATE',
      changes: { is_active: { old: !isActive, new: isActive } }, userId,
    });
    return r.rows[0];
  });
};

module.exports = { createCustomer, updateCustomer, setCustomerActive };
