require('dotenv').config();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');
const { makeRng } = require('./lib/rng');
const { buildCalendar, iso, utc, addDays } = require('./lib/calendar');
const { bulkInsert } = require('./lib/bulk');

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v === undefined ? true : v];
}));
const DAYS = parseInt(args.days || '730', 10);
const SEED = parseInt(args.seed || '20260101', 10);
const SCALE = parseFloat(args.scale || '3');
const todayLocal = () => { const d = new Date(); return utc(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const END = args.end ? new Date(`${args.end}T00:00:00Z`) : todayLocal();
const START = addDays(END, -(DAYS - 1));
const rng = makeRng(SEED);

const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 1e4) / 1e4;
const uid = () => crypto.randomUUID();
const pad = (n, w = 5) => String(n).padStart(w, '0');
const yearsBetween = (a, b) => (b - a) / (365 * 86400000);

const DEMAND = {
  'SIL-EJE-001': { rate: 0.95, growth: 0.06 },
  'SIL-ERG-002': { rate: 0.55, growth: 0.45 },
  'SIL-VIS-003': { rate: 0.95, growth: 0.05 },
  'SIL-EST-004': { rate: 1.15, growth: 0.04 },
  'ESC-L-001':   { rate: 0.42, growth: 0.07 },
  'ESC-REC-002': { rate: 0.62, growth: 0.05 },
  'ESC-ESQ-003': { rate: 0.34, growth: 0.06 },
  'LIB-5N-001':  { rate: 0.42, growth: 0.05 },
  'LIB-3N-002':  { rate: 0.36, growth: -0.28 },
  'MES-REU-001': { rate: 0.11, growth: 0.08 },
  'MES-AUX-002': { rate: 0.55, growth: 0.05 },
  'MES-CEN-003': { rate: 0.32, growth: 0.03, dropDaysBeforeEnd: 150, dropFactor: 0.10, deadDaysBeforeEnd: 75 },  
  'ARC-2C-001':  { rate: 0.46, growth: 0.04 },
  'ARC-4C-002':  { rate: 0.30, growth: 0.05 },
  'ARC-LAT-003': { rate: 0.045, growth: 0 },
};

const MISCALIBRATED = { 'ESC-L-001': { rop: 1.8, rq: 1.6 }, 'MES-AUX-002': { rop: 0.5, rq: 0.6 } };
const KEEP_MASTER_POLICY = ['ARC-LAT-003'];

const HALTS = [{ sku: 'ARC-4C-002', daysBeforeEnd: 24 }];
const FORCED_BATCHES = [{ sku: 'MES-CEN-003', daysBeforeEnd: 170, qty: 110 }, { sku: 'ARC-LAT-003', daysBeforeEnd: 300, qty: 6 }];

const SEASON = {
  Sillas:      [1.15, 1.10, 1.00, 0.95, 0.95, 0.90, 0.90, 1.05, 1.15, 1.00, 1.10, 0.75],
  Escritorios: [1.20, 1.10, 1.00, 0.90, 0.95, 0.90, 0.85, 1.00, 1.10, 1.00, 1.10, 0.80],
  Libreros:    [1.05, 1.00, 1.00, 0.95, 1.00, 0.95, 0.90, 1.15, 1.15, 1.00, 1.00, 0.85],
  Mesas:       [1.00, 1.00, 1.05, 1.00, 1.00, 0.95, 0.90, 0.95, 1.00, 1.05, 1.20, 0.85],
  Archiveros:  [1.25, 1.15, 1.05, 0.95, 0.90, 0.90, 0.85, 0.95, 1.00, 1.00, 1.00, 0.80],
};
const WEEKDAY = [0.08, 1.15, 1.15, 1.10, 1.05, 0.95, 0.35]; 
const EVENT = { BUEN_FIN: 1.65, HOT_SALE: 1.25, REGRESO_A_CLASES: 1.12, SEMANA_SANTA: 0.45, FIN_DE_ANO: 0.80 };
const LABOR = { Sillas: 520, Escritorios: 480, Libreros: 300, Mesas: 420, Archiveros: 360 };
const TARGET_MARGIN = { Sillas: 0.45, Escritorios: 0.40, Libreros: 0.42, Mesas: 0.38, Archiveros: 0.35 };
const INFLATION = { 'MAT-MET': 0.09, 'MAT-MDF': 0.06, 'MAT-TEL': 0.04, 'MAT-PIN': 0.05, 'MAT-ESP': 0.05, 'MAT-MEC': 0.04, 'MAT-RUE': 0.04, 'MAT-COR': 0.04, 'MAT-TOR': 0.03 };
const PACK = { PZA: 10, KIT: 20, RLL: 1, SAC: 2 };
const CITY_WH = { 'Tijuana': 0, 'Monterrey': 1, 'Ciudad de México': 2 };

const SEGMENT_QTY = {
  CORPORATE:   { q: [1, 2, 3, 5, 8, 12], w: [30, 20, 12, 15, 12, 11] },
  DISTRIBUTOR: { q: [5, 8, 10, 15, 20, 30], w: [15, 20, 25, 20, 12, 8] },
  CONSUMER:    { q: [1, 2, 3, 4], w: [50, 28, 14, 8] },
  HOME_OFFICE: { q: [1, 1, 2], w: [70, 20, 10] },
};
const AFFINITY = {
  CORPORATE:   { Sillas: 1.3, Escritorios: 1.3, Libreros: 0.9, Mesas: 1.2, Archiveros: 1.1 },
  DISTRIBUTOR: { Sillas: 1.2, Escritorios: 0.9, Libreros: 1.0, Mesas: 1.1, Archiveros: 0.8 },
  CONSUMER:    { Sillas: 1.2, Escritorios: 1.0, Libreros: 1.0, Mesas: 0.8, Archiveros: 0.9 },
  HOME_OFFICE: { Sillas: 1.5, Escritorios: 1.4, Libreros: 0.9, Mesas: 0.5, Archiveros: 0.4 },
};

const PHASE_HOUR = { open: 7, receipts: 8, prod: 9, orders: 10, confirm: 11, ship: 12, returns: 14, transfer: 15, adjust: 16 };

const run = async () => {
  const client = await pool.connect();
  const t0 = Date.now();
  try {
    const q = async (sql, params = []) => (await client.query(sql, params)).rows;
    const existing = (await q(`SELECT (SELECT COUNT(*) FROM inventory_movements) AS mv, (SELECT COUNT(*) FROM sales_orders) AS so`))[0];
    if ((Number(existing.mv) > 0 || Number(existing.so) > 0) && !args.force) {
      console.error('Ya existe historia en la base. Usa --force para borrarla y regenerarla.');
      return;
    }

    const products = (await q(`
      SELECT p.product_id, p.sku, p.name, p.unit_of_measure, p.list_price, p.volume_m3, p.lead_time_days,
             p.reorder_point, p.reorder_quantity, pc.category_id, pc.name AS category
      FROM products p JOIN product_categories pc ON pc.category_id = p.category_id ORDER BY p.sku`));
    const materials = (await q(`SELECT * FROM raw_materials ORDER BY sku`));
    const bomRows = await q(`SELECT product_id, material_id, quantity_required FROM bill_of_materials`);
    const links = await q(`
      SELECT ms.material_id, ms.supplier_id, ms.is_preferred, ms.unit_cost, ms.lead_time_days, s.code, s.on_time_delivery_rate
      FROM material_suppliers ms JOIN suppliers s ON s.supplier_id = ms.supplier_id`);
    const suppliers = await q(`SELECT * FROM suppliers ORDER BY code`);
    const customersDb = await q(`SELECT customer_id, code, name, segment, city FROM customers ORDER BY code`);
    const warehouses = await q(`SELECT warehouse_id, code, name, warehouse_type FROM warehouses ORDER BY code`);
    const WH_ORDER = ['ALM-TIJ', 'ALM-MTY', 'ALM-CDM'];
    const W = WH_ORDER.map((c) => warehouses.find((w) => w.code === c));
    if (W.some((w) => !w) || products.length === 0) throw new Error('Faltan datos maestros: ejecuta 01_master.js primero.');
    const admin = (await q(`SELECT user_id FROM users WHERE email = 'admin@inventory.com'`))[0];
    if (!admin) throw new Error('Falta el usuario administrador: ejecuta 00_auth.js primero.');

    const demoUsers = [
      ['gerente@inventory.com', 'Rodrigo', 'Salazar', 'MANAGER'],
      ['gerente2@inventory.com', 'Daniela', 'Ibarra', 'MANAGER'],
      ['operador1@inventory.com', 'Miguel', 'Contreras', 'OPERATOR'],
      ['operador2@inventory.com', 'Sofía', 'Navarro', 'OPERATOR'],
      ['consulta@inventory.com', 'Elena', 'Ortega', 'VIEWER'],
    ];
    const hash = await bcrypt.hash('Inventario2026', 12);
    for (const [email, first, last, role] of demoUsers) {
      await client.query(`
        INSERT INTO users (user_id, role_id, email, password_hash, first_name, last_name, must_change_password)
        SELECT gen_random_uuid(), role_id, $1, $2, $3, $4, false FROM roles WHERE name = $5
        ON CONFLICT (email) DO NOTHING`, [email, hash, first, last, role]);
    }
    const userByRole = async (email) => (await q(`SELECT user_id FROM users WHERE email = $1`, [email]))[0].user_id;
    const managers = [await userByRole('gerente@inventory.com'), await userByRole('gerente2@inventory.com'), admin.user_id];
    const operators = [await userByRole('operador1@inventory.com'), await userByRole('operador2@inventory.com')];

    const prefCost = {};
    for (const l of links) if (l.is_preferred) prefCost[l.material_id] = Number(l.unit_cost);
    const M = materials.map((m, idx) => ({
      idx, id: m.material_id, sku: m.sku, name: m.name, unit: m.unit_of_measure, cost: prefCost[m.material_id] ?? Number(m.unit_cost),
      lead: m.lead_time_days, variance: m.lead_time_variance, vol: Number(m.volume_m3),
      links: links.filter((l) => l.material_id === m.material_id)
        .sort((a, b) => Number(b.is_preferred) - Number(a.is_preferred)),
      infl: INFLATION[m.sku.slice(0, 7)] ?? 0.03,
    }));
    const matIdx = Object.fromEntries(M.map((m) => [m.id, m.idx]));

    const P = products.map((p, idx) => {
      const bom = bomRows.filter((b) => b.product_id === p.product_id).map((b) => ({ m: matIdx[b.material_id], qty: Number(b.quantity_required) }));
      const bomCost = bom.reduce((s, b) => s + b.qty * M[b.m].cost, 0);
      const stdCost = round2(bomCost * 1.06 + LABOR[p.category]);
      const rawPrice = stdCost / (1 - TARGET_MARGIN[p.category]);
      const listPrice = Math.ceil(rawPrice / 100) * 100 - 10;
      return {
        idx, id: p.product_id, sku: p.sku, name: p.name, unit: p.unit_of_measure, category: p.category, categoryId: p.category_id,
        vol: Number(p.volume_m3), lead: p.lead_time_days, bom, stdCost, price: listPrice,
        masterRop: p.reorder_point, masterRq: p.reorder_quantity, ...DEMAND[p.sku], rate: DEMAND[p.sku].rate * SCALE,
      };
    });
    if (P.some((p) => !p.rate)) throw new Error('Hay productos sin parámetros de demanda en DEMAND');

    const C = customersDb.map((c) => ({
      id: c.customer_id, name: c.name, segment: c.segment, wh: CITY_WH[c.city] ?? 0,
      weight: rng.lognormal(0.8) * (c.segment === 'DISTRIBUTOR' ? 1.6 : c.segment === 'CORPORATE' ? 1.3 : 1),
    }));
    const customerWeightTotal = C.reduce((s, c) => s + c.weight, 0);
    const regionShare = [0, 1, 2].map((w) => C.filter((c) => c.wh === w).reduce((s, c) => s + c.weight, 0) / customerWeightTotal);

    const avgGrowth = (p) => Math.exp(p.growth * (DAYS / 365) * 0.5);
    const muProd = (p) => p.rate * avgGrowth(p);
    for (const p of P) {
      if (KEEP_MASTER_POLICY.includes(p.sku)) { p.rop = p.masterRop; p.rq = p.masterRq; continue; }
      const mu = muProd(p) * 1.12;
      const mis = MISCALIBRATED[p.sku] || { rop: 1, rq: 1 };
      p.rop = Math.max(2, Math.ceil(mu * (p.lead + 3) * 1.1 + mu * 3) * mis.rop);
      p.rop = Math.ceil(p.rop);
      p.rq = Math.max(5, Math.ceil((mu * 20 * mis.rq) / 5) * 5);
    }
    for (const m of M) {
      const mu = P.reduce((s, p) => s + muProd(p) * 1.12 * (p.bom.find((b) => b.m === m.idx)?.qty || 0), 0);
      const pack = PACK[m.unit] || 1;
      m.mu = mu;
      m.rop = Math.max(2, Math.ceil(mu * (m.lead + m.variance + 2)));
      m.rq = Math.max(pack, Math.ceil((mu * 21) / pack) * pack);
    }

    const stP = P.map(() => W.map(() => ({ on: 0, res: 0, lastIn: null, lastOut: null })));
    const stM = M.map(() => W.map(() => ({ on: 0 })));
    const out = {
      movements: [], salesOrders: [], salesLines: [], shipments: [], shipmentLines: [], returns: [], returnLines: [],
      purchaseOrders: [], poLines: [], receipts: [], receiptLines: [], snapshots: [], audit: [],
    };
    const calendar = buildCalendar(START.getUTCFullYear(), END.getUTCFullYear() + 1);

    let dayKey = iso(START);
    let clock = {};
    const stamp = (phase) => {
      clock[phase] = (clock[phase] || 0) + 1;
      const secs = Math.min(PHASE_HOUR[phase] * 3600 + clock[phase] * 41 + Math.floor(rng.next() * 30), 86399);
      const hh = String(Math.floor(secs / 3600)).padStart(2, '0');
      const mm = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      return `${dayKey}T${hh}:${mm}:${ss}-07:00`;
    };
    const stampAt = (key, phase) => { const saved = dayKey; dayKey = key; const s = stamp(phase); dayKey = saved; return s; };

    const movement = (o) => {
      const row = {
        movement_id: uid(), product_id: null, material_id: null, category_id: null, warehouse_dest_id: null, reason_code: null,
        balance_after_dest: null, unit_cost_at_time: null, reference_type: 'MANUAL', reference_id: null, document_number: null,
        notes: null, balance_after: null, ...o,
      };
      out.movements.push(row);
      return row;
    };
    const audit = (type, id, label, action, changes, by, at) =>
      out.audit.push({ entity_type: type, entity_id: id, entity_label: label, action, changes, changed_by: by, changed_at: at });

    const priceIdx = (key) => Math.pow(1.055, -(END.getUTCFullYear() - Number(key.slice(0, 4))));
    const costIdx = (m, key) => Math.pow(1 + m.infl, -yearsBetween(new Date(`${key}T00:00:00Z`), END));
    const prodCostAt = (p, key) => round2(p.stdCost * Math.pow(1.045, -yearsBetween(new Date(`${key}T00:00:00Z`), END)));
    const matCostAt = (m, key) => round2(m.cost * costIdx(m, key));
    const isSunday = (d) => d.getUTCDay() === 0;
    const nextWorkday = (d) => (isSunday(d) ? addDays(d, 1) : d);

    {
      dayKey = iso(START);
      clock = {};
      const startKey = dayKey;
      for (const m of M) {
        const qty = round4(m.rq * 1.1 + m.rop * 0.6);
        stM[m.idx][0].on = qty;
        movement({
          material_id: m.id, warehouse_id: W[0].warehouse_id, movement_type: 'ADJUSTMENT_IN', reason_code: 'COUNT_CORRECTION', quantity: qty,
          balance_after: qty, unit_cost_at_time: matCostAt(m, startKey), moved_at: stamp('open'), moved_by: admin.user_id,
          notes: 'Inventario inicial (carga del sistema)',
        });
      }
      for (const p of P) {
        const mu = muProd(p);
        for (let w = 0; w < 3; w++) {
          const qty = Math.ceil(mu * (w === 0 ? 16 : 22) * (w === 0 ? 1 : regionShare[w] * 2.2));
          if (qty <= 0) continue;
          stP[p.idx][w].on = qty;
          stP[p.idx][w].lastIn = `${startKey}T07:00:00-07:00`;
          movement({
            product_id: p.id, category_id: p.categoryId, warehouse_id: W[w].warehouse_id, movement_type: 'ADJUSTMENT_IN',
            reason_code: 'COUNT_CORRECTION', quantity: qty, balance_after: qty, unit_cost_at_time: prodCostAt(p, startKey),
            moved_at: stamp('open'), moved_by: admin.user_id, notes: 'Inventario inicial (carga del sistema)',
          });
        }
      }
    }

    let soSeq = 0;
    let poSeq = 0;
    const backlog = [];
    const openOrders = [];
    const inTransit = [];
    const deliveredOrders = [];
    const pendingReturns = [];
    const poSchedule = new Map();
    const openPOs = [];
    const productionQueue = [];
    const inProduction = P.map(() => 0);
    const onOrderM = M.map(() => 0);
    const shippedLog = P.map(() => W.map(() => []));

    const available = (p, w) => stP[p.idx][w].on - stP[p.idx][w].res;

    const eventFactor = (cal, dow, p, key) => {
      let f = WEEKDAY[dow];
      if (cal.is_holiday) f *= 0.15;
      const ev = cal.event_name;
      if (ev === 'REGRESO_A_CLASES') f *= ['Escritorios', 'Sillas', 'Libreros'].includes(p.category) ? EVENT[ev] : 1.0;
      else if (ev === 'BUEN_FIN') f *= p.category === 'Archiveros' ? 1.2 : EVENT[ev];
      else if (ev) f *= EVENT[ev];
      return f;
    };

    const demandFor = (p, date, cal) => {
      const key = iso(date);
      const yrs = yearsBetween(START, date);
      let mu = p.rate * Math.exp(p.growth * yrs) * SEASON[p.category][date.getUTCMonth()] * eventFactor(cal, date.getUTCDay(), p, key);
      if (p.deadDaysBeforeEnd && date >= addDays(END, -p.deadDaysBeforeEnd)) mu = 0;
      else if (p.dropDaysBeforeEnd && date >= addDays(END, -p.dropDaysBeforeEnd)) mu *= p.dropFactor;
      return mu;
    };

    const pickCustomer = (p) => {
      const weights = C.map((c) => c.weight * (AFFINITY[c.segment][p.category] || 1));
      return rng.weighted(C, weights);
    };

    const chunk = (seg, remaining, p) => {
      const d = SEGMENT_QTY[seg];
      let qty = rng.weighted(d.q, d.w);
      if (p.vol > 0.9) qty = Math.min(qty, seg === 'DISTRIBUTOR' ? 6 : 3);
      return Math.max(1, Math.min(qty, remaining));
    };

    const discountFor = (c, qty, cal) => {
      let d = 0;
      if (c.segment === 'CORPORATE') d = rng.between(0.05, 0.12) + (qty >= 10 ? 0.03 : 0);
      else if (c.segment === 'DISTRIBUTOR') d = rng.between(0.18, 0.24);
      else d = rng.between(0, c.segment === 'CONSUMER' ? 0.04 : 0.03);
      if (['BUEN_FIN', 'HOT_SALE'].includes(cal.event_name) && c.segment !== 'DISTRIBUTOR') d += 0.08;
      return Math.round(d * 1e4) / 1e4;
    };

    const newOrders = (date, cal) => {
      const key = iso(date);
      const byCustomer = new Map();
      const add = (c, p, qty, project = false) => {
        if (!byCustomer.has(c.id)) byCustomer.set(c.id, { c, lines: new Map(), project });
        const o = byCustomer.get(c.id);
        o.project = o.project || project;
        o.lines.set(p.idx, (o.lines.get(p.idx) || 0) + qty);
      };
      for (const p of P) {
        let units = rng.negbin(demandFor(p, date, cal), 6);
        while (units > 0) {
          const c = pickCustomer(p);
          const qty = chunk(c.segment, units, p);
          add(c, p, qty);
          units -= qty;
        }
      }
      if (![0, 6].includes(date.getUTCDay()) && !cal.is_holiday && rng.chance(Math.min(0.2, 0.045 * SCALE * 0.55))) {
        const corp = rng.pick(C.filter((c) => c.segment === 'CORPORATE'));
        const cats = rng.pick([['Escritorios', 'Sillas'], ['Sillas', 'Archiveros', 'Libreros'], ['Mesas', 'Sillas', 'Escritorios'], ['Escritorios', 'Sillas', 'Archiveros']]);
        for (const cat of cats) {
          const pool_ = P.filter((p) => p.category === cat && !(p.dropDaysBeforeEnd && date >= addDays(END, -p.dropDaysBeforeEnd)));
          const p = rng.pick(pool_);
          add(corp, p, p.vol > 0.9 ? rng.int(2, 6) : rng.int(6, 24), true);
        }
      }

      for (const { c, lines, project } of byCustomer.values()) {
        const discByLine = {};
        const order = {
          id: uid(), number: `ORD-${key.slice(0, 4)}-${pad(++soSeq)}`, customer: c, wh: c.wh, date: key, project,
          createdAt: stamp('orders'), createdBy: rng.pick(managers.concat(operators)),
          lines: [...lines.entries()].map(([pi, qty]) => {
            const p = P[pi];
            const disc = discountFor(c, qty, cal);
            discByLine[pi] = disc;
            return { id: uid(), p, qty, delivered: 0, returned: 0, price: Math.round(p.price * priceIdx(key) / 10) * 10, disc };
          }),
          status: 'DRAFT', shipments: [], returns: [], backlogSince: key,
          cancelOn: rng.chance(0.025) ? iso(addDays(date, rng.int(0, 3))) : null,
          channel: c.segment === 'DISTRIBUTOR' ? 'DISTRIBUTOR'
            : c.segment === 'CORPORATE' ? 'DIRECT'
              : c.segment === 'HOME_OFFICE' ? (rng.chance(0.7) ? 'ONLINE' : 'RETAIL')
                : (rng.chance(0.55) ? 'RETAIL' : 'DIRECT'),
        };
        if (['BUEN_FIN', 'HOT_SALE'].includes(cal.event_name) && c.segment !== 'CORPORATE' && rng.chance(0.4)) order.channel = 'ONLINE';
        order.promised = iso(addDays(date, (project ? 21 : c.wh === 0 ? 3 : 6)));
        order.shippingMode = c.wh === 0 && rng.chance(0.4) ? 'PICKUP' : rng.chance(0.15) ? 'EXPRESS' : 'GROUND';
        const gross = order.lines.reduce((s, l) => s + l.qty * l.price, 0);
        audit('SALES_ORDER', order.id, order.number, 'CREATE', {
          customer: { old: null, new: c.name }, warehouse: { old: null, new: W[order.wh].name },
          total: { old: null, new: round2(gross * 1.16) }, lines_count: { old: null, new: order.lines.length },
        }, order.createdBy, order.createdAt);
        out.salesOrders.push(order);
        backlog.push(order);
      }
    };

    const reserve = (order, wh) => {
      for (const l of order.lines) stP[l.p.idx][wh].res += l.qty;
    };
    const release = (order) => {
      for (const l of order.lines) {
        const pending = l.qty - l.delivered;
        if (pending > 0) stP[l.p.idx][order.wh].res = Math.max(0, stP[l.p.idx][order.wh].res - pending);
      }
    };

    const cancelOrder = (order, date, reason) => {
      if (order.status === 'CONFIRMED') release(order);
      const old = order.status;
      order.status = 'CANCELLED';
      order.cancelledAt = stamp('confirm');
      order.cancelReason = reason;
      audit('SALES_ORDER', order.id, order.number, 'UPDATE', { status: { old, new: 'CANCELLED' }, cancel_reason: { old: null, new: reason } }, rng.pick(managers), order.cancelledAt);
    };

    const confirmBacklog = (date) => {
      const key = iso(date);
      backlog.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      for (let i = 0; i < backlog.length;) {
        const order = backlog[i];
        if (order.cancelOn && order.cancelOn <= key) {
          cancelOrder(order, date, rng.pick(['El cliente canceló el pedido', 'Pedido duplicado', 'El cliente ya no lo necesita']));
          backlog.splice(i, 1);
          continue;
        }
        const tryWh = order.wh === 0 ? [0] : [order.wh, 0];
        const fits = (w) => order.lines.every((l) => available(l.p, w) >= l.qty);
        const wh = tryWh.find(fits);
        if (wh !== undefined) {
          order.wh = wh;
          reserve(order, wh);
          order.status = 'CONFIRMED';
          order.confirmedAt = stamp('confirm');
          order.shipOn = iso(nextWorkday(addDays(date, wh === 0 && order.customer.wh === 0 ? rng.int(0, 1) : rng.int(1, 3))));
          audit('SALES_ORDER', order.id, order.number, 'UPDATE', { status: { old: 'DRAFT', new: 'CONFIRMED' } }, rng.pick(managers), order.confirmedAt);
          openOrders.push(order);
          backlog.splice(i, 1);
          continue;
        }
        const age = (date - new Date(`${order.date}T00:00:00Z`)) / 86400000;
        if (age > 12) {
          cancelOrder(order, date, 'Sin existencias para surtir en tiempo');
          backlog.splice(i, 1);
          continue;
        }
        i++;
      }
    };

    const shipOrders = (date) => {
      const key = iso(date);
      for (let i = 0; i < openOrders.length;) {
        const order = openOrders[i];
        if (order.cancelOn && order.cancelOn <= key && order.status === 'CONFIRMED' && !order.shipments.length) {
          cancelOrder(order, date, rng.pick(['El cliente canceló el pedido', 'Cambio de proveedor del cliente']));
          openOrders.splice(i, 1);
          continue;
        }
        if (order.shipOn > key) { i++; continue; }

        const partial = order.lines.length > 0 && rng.chance(0.07) && order.lines.some((l) => l.qty - l.delivered >= 4);
        const items = [];
        for (const l of order.lines) {
          const pending = l.qty - l.delivered;
          if (pending <= 0) continue;
          const qty = partial ? Math.floor(pending * rng.between(0.5, 0.85)) : pending;
          if (qty > 0 && stP[l.p.idx][order.wh].on >= qty) items.push({ l, qty });
        }
        if (items.length === 0) { order.shipOn = iso(addDays(date, 1)); i++; continue; }

        const number = `${order.number}-E${order.shipments.length + 1}`;
        const at = stamp('ship');
        const by = rng.pick(operators);
        const shipment = { id: uid(), order, number, at, by, items: [], notes: order.shippingMode === 'PICKUP' ? 'Recoge en almacén' : null };
        for (const { l, qty } of items) {
          const s = stP[l.p.idx][order.wh];
          s.on = round4(s.on - qty);
          s.res = Math.max(0, round4(s.res - qty));
          s.lastOut = at;
          l.delivered = round4(l.delivered + qty);
          shipment.items.push({ l, qty });
          shippedLog[l.p.idx][order.wh].push([key, qty]);
          movement({
            product_id: l.p.id, category_id: l.p.categoryId, warehouse_id: W[order.wh].warehouse_id, movement_type: 'ISSUE', quantity: qty,
            balance_after: s.on, unit_cost_at_time: prodCostAt(l.p, key), reference_type: 'SALE', reference_id: order.id,
            document_number: number, moved_at: at, moved_by: by, notes: `Envío ${number} de la orden ${order.number}`,
          });
        }
        order.shipments.push(shipment);
        out.shipments.push(shipment);
        const remaining = order.lines.reduce((s, l) => s + (l.qty - l.delivered), 0);
        const newStatus = remaining > 0 ? 'PARTIALLY_SHIPPED' : 'SHIPPED';
        const old = order.status;
        order.status = newStatus;
        order.shippedDate = order.shippedDate || key;
        audit('SALES_ORDER', order.id, order.number, 'UPDATE', {
          status: { old, new: newStatus },
          shipment: { number, items: items.map(({ l, qty }) => ({ sku: l.p.sku, name: l.p.name, unit: l.p.unit, quantity: qty })) },
        }, by, at);

        if (remaining > 0) {
          order.shipOn = iso(nextWorkday(addDays(date, rng.int(2, 6))));
          i++;
        } else {
          const transit = order.shippingMode === 'PICKUP' ? 0 : order.wh === order.customer.wh ? rng.int(1, 2) : rng.int(4, 6);
          order.deliverOn = iso(addDays(date, transit));
          inTransit.push(order);
          openOrders.splice(i, 1);
        }
      }

      for (let i = 0; i < openOrders.length; i++) {
        const order = openOrders[i];
        if (order.status !== 'PARTIALLY_SHIPPED') continue;
        const first = order.shipments[0].at.slice(0, 10);
        if ((date - new Date(`${first}T00:00:00Z`)) / 86400000 > 14 && rng.chance(0.2)) {
          const notShipped = [];
          release(order);
          order.lines = order.lines.filter((l) => {
            const pending = l.qty - l.delivered;
            if (pending > 0) notShipped.push({ sku: l.p.sku, name: l.p.name, unit: l.p.unit, quantity: pending });
            if (l.delivered > 0) { l.qty = l.delivered; return true; }
            return false;
          });
          const old = order.status;
          order.status = 'SHIPPED';
          order.deliverOn = iso(addDays(date, 2));
          const at = stamp('confirm');
          audit('SALES_ORDER', order.id, order.number, 'UPDATE', {
            status: { old, new: 'SHIPPED' },
            closed_short: { items: notShipped, total: { old: null, new: null } },
          }, rng.pick(managers), at);
          inTransit.push(order);
          openOrders.splice(i, 1);
          i--;
        }
      }
    };

    const deliverOrders = (date) => {
      const key = iso(date);
      for (let i = 0; i < inTransit.length;) {
        const order = inTransit[i];
        if (order.deliverOn > key) { i++; continue; }
        order.status = 'DELIVERED';
        order.deliveredDate = key;
        const at = stamp('returns');
        audit('SALES_ORDER', order.id, order.number, 'UPDATE', { status: { old: 'SHIPPED', new: 'DELIVERED' } }, rng.pick(managers), at);
        inTransit.splice(i, 1);
        if (rng.chance(0.022)) pendingReturns.push({ order, on: iso(addDays(date, rng.int(3, 15))) });
      }
      for (let i = 0; i < pendingReturns.length;) {
        const r = pendingReturns[i];
        if (r.on > key) { i++; continue; }
        const { order } = r;
        const line = rng.pick(order.lines.filter((l) => l.delivered - l.returned > 0));
        pendingReturns.splice(i, 1);
        if (!line) continue;
        const qty = Math.max(1, Math.ceil((line.delivered - line.returned) * rng.between(0.3, 1)));
        const reason = rng.chance(0.3) ? 'DAMAGED' : 'CUSTOMER_REQUEST';
        const number = `${order.number}-D${order.returns.length + 1}`;
        const at = stamp('returns');
        const by = rng.pick(managers);
        const s = stP[line.p.idx][order.wh];
        s.on = round4(s.on + qty);
        s.lastIn = at;
        line.returned = round4(line.returned + qty);
        movement({
          product_id: line.p.id, category_id: line.p.categoryId, warehouse_id: W[order.wh].warehouse_id, movement_type: 'RETURN_CUSTOMER',
          reason_code: reason, quantity: qty, balance_after: s.on, unit_cost_at_time: prodCostAt(line.p, key), reference_type: 'SALE',
          reference_id: order.id, document_number: number, moved_at: at, moved_by: by,
          notes: `Devolución ${number} de la orden ${order.number}`,
        });
        if (reason === 'DAMAGED') {
          s.on = round4(s.on - qty);
          movement({
            product_id: line.p.id, category_id: line.p.categoryId, warehouse_id: W[order.wh].warehouse_id, movement_type: 'ADJUSTMENT_OUT',
            reason_code: 'DAMAGED', quantity: qty, balance_after: s.on, unit_cost_at_time: prodCostAt(line.p, key), reference_type: 'SALE',
            reference_id: order.id, document_number: number, moved_at: stamp('returns'), moved_by: by,
            notes: `Baja automática: devolución ${number} dañada`,
          });
        }
        const ret = { id: uid(), order, number, reason, at, by, items: [{ l: line, qty }] };
        order.returns.push(ret);
        out.returns.push(ret);
        audit('SALES_ORDER', order.id, order.number, 'UPDATE', {
          return: { number, reason_code: reason, items: [{ sku: line.p.sku, name: line.p.name, unit: line.p.unit, quantity: qty }] },
        }, by, at);
      }
    };

    const networkPosition = (p) => {
      let pos = inProduction[p.idx];
      for (let w = 0; w < 3; w++) pos += available(p, w);
      return pos;
    };

    const planProduction = (date) => {
      if (isSunday(date)) return;
      for (const p of P) {
        if (networkPosition(p) <= p.rop) {
          const due = nextWorkday(addDays(date, p.lead));
          productionQueue.push({ p, qty: p.rq, due: iso(due) });
          inProduction[p.idx] += p.rq;
        }
      }
    };

    const completeProduction = (date) => {
      const key = iso(date);
      for (let i = 0; i < productionQueue.length;) {
        const job = productionQueue[i];
        if (job.due > key || isSunday(date)) { i++; continue; }
        const { p } = job;
        if (HALTS.some((h) => h.sku === p.sku && date >= addDays(END, -h.daysBeforeEnd))) { i++; continue; }
        let feasible = job.qty;
        for (const b of p.bom) feasible = Math.min(feasible, Math.floor((stM[b.m][0].on + 1e-9) / b.qty));
        if (feasible < Math.ceil(job.qty * 0.5) && !job.forced) {
          job.due = iso(addDays(date, 1));
          i++;
          continue;
        }
        const qty = Math.max(0, feasible);
        if (qty === 0) { job.due = iso(addDays(date, 1)); i++; continue; }
        const by = rng.pick(operators);
        const at = stamp('prod');
        const s = stP[p.idx][0];
        s.on = round4(s.on + qty);
        s.lastIn = at;
        const entry = movement({
          product_id: p.id, category_id: p.categoryId, warehouse_id: W[0].warehouse_id, movement_type: 'RECEIPT', quantity: qty,
          balance_after: s.on, unit_cost_at_time: prodCostAt(p, key), reference_type: 'PRODUCTION', moved_at: at, moved_by: by,
          notes: `Producción de ${qty} unidad(es)`,
        });
        for (const b of p.bom) {
          const need = round4(qty * b.qty);
          const ms = stM[b.m][0];
          ms.on = Math.max(0, round4(ms.on - need));
          movement({
            material_id: M[b.m].id, warehouse_id: W[0].warehouse_id, movement_type: 'ISSUE', quantity: need, balance_after: ms.on,
            unit_cost_at_time: matCostAt(M[b.m], key), reference_type: 'PRODUCTION', reference_id: entry.movement_id,
            moved_at: stamp('prod'), moved_by: by, notes: `Consumo automático de BOM por producción de ${qty} unidad(es) de producto`,
          });
        }
        if (!job.forced) inProduction[p.idx] = Math.max(0, inProduction[p.idx] - job.qty);
        productionQueue.splice(i, 1);
        if (qty < job.qty && !job.forced) {
        }
      }
    };

    const localRate = (p, w, key) => {
      const from = iso(addDays(new Date(`${key}T00:00:00Z`), -28));
      return shippedLog[p.idx][w].filter(([d]) => d > from).reduce((s, [, q]) => s + q, 0) / 28;
    };

    const transfers = (date) => {
      const key = iso(date);
      const dow = date.getUTCDay();
      if (![1, 4].includes(dow)) return;
      for (const w of [1, 2]) {
        const items = [];
        for (const p of P) {
          const rate = localRate(p, w, key) || (p.dropDaysBeforeEnd ? 0 : muProd(p) * regionShare[w] * 0.5);
          const buildup = w === 2 && date >= addDays(END, -12) && date < addDays(END, -4) ? 2.8 : 1;
          const target = Math.ceil(rate * 24 * buildup);
          const have = stP[p.idx][w].on - stP[p.idx][w].res;
          if (target <= 0 || have >= target * 0.55) continue;
          const spare = available(p, 0) - Math.ceil(localRate(p, 0, key) * 6);
          const qty = Math.min(target - have, spare);
          if (qty >= 1) items.push({ p, qty: Math.floor(qty) });
        }
        if (items.length === 0) continue;
        const transferId = uid();
        const by = rng.pick(operators);
        for (const { p, qty } of items) {
          if (qty < 1) continue;
          const src = stP[p.idx][0];
          const dst = stP[p.idx][w];
          src.on = round4(src.on - qty); src.lastOut = stamp('transfer');
          dst.on = round4(dst.on + qty); dst.lastIn = src.lastOut;
          movement({
            product_id: p.id, category_id: p.categoryId, warehouse_id: W[0].warehouse_id, warehouse_dest_id: W[w].warehouse_id,
            movement_type: 'TRANSFER', quantity: qty, balance_after: src.on, balance_after_dest: dst.on, unit_cost_at_time: prodCostAt(p, key),
            reference_type: 'TRANSFER', reference_id: transferId, moved_at: src.lastOut, moved_by: by,
            notes: `Reabasto semanal a ${W[w].name}`,
          });
        }
      }
    };

    const poAudit = (po, action, changes, by, at) => audit('PURCHASE_ORDER', po.id, po.number, action, changes, by, at);

    const reviewPurchasing = (date) => {
      if ([0, 6].includes(date.getUTCDay())) return;
      const key = iso(date);
      for (const m of M) {
        const pos = stM[m.idx][0].on + onOrderM[m.idx];
        if (pos > m.rop) continue;
        const k = Math.max(1, Math.ceil((m.rop + m.rq * 0.5 - pos) / m.rq));
        const qty = k * m.rq;
        const backup = m.links.filter((l) => !l.is_preferred);
        const link = backup.length && rng.chance(0.12) ? rng.pick(backup) : m.links.find((l) => l.is_preferred) || m.links[0];
        createPO(date, key, m, link, qty);
      }
    };

    const createPO = (date, key, m, link, qty) => {
      const supplier = suppliers.find((s) => s.supplier_id === link.supplier_id);
      const lead = link.lead_time_days || m.lead;
      const po = {
        id: uid(), number: `OC-${key.slice(0, 4)}-${pad(++poSeq)}`, supplier, date: key, origin: rng.chance(0.35) ? 'REORDER_ALERT' : 'MANUAL',
        expected: iso(addDays(date, lead)), status: 'ORDERED', createdBy: rng.pick(managers), createdAt: stamp('receipts'),
        lines: [{ id: uid(), m, qty, received: 0, cost: round2(Number(link.unit_cost) * costIdx(m, key)) }],
        receipts: [], supplierRef: rng.chance(0.4) ? `COT-${rng.int(1000, 9999)}` : null,
      };
      out.purchaseOrders.push(po);
      openPOs.push(po);
      onOrderM[m.idx] += qty;
      poAudit(po, 'CREATE', {
        supplier: { old: null, new: supplier.name }, origin: { old: null, new: po.origin },
        total: { old: null, new: round2(qty * po.lines[0].cost * 1.16) }, lines_count: { old: null, new: 1 },
      }, po.createdBy, po.createdAt);
      poAudit(po, 'UPDATE', { status: { old: 'DRAFT', new: 'ORDERED' } }, po.createdBy, stamp('receipts'));

      const onTime = Math.min(0.985, Number(supplier.on_time_delivery_rate) / 0.9);
      let delay = 0;
      if (!rng.chance(onTime)) delay = rng.int(1, 2 * m.variance + 3) * (rng.chance(0.12) ? 2 : 1);
      else if (rng.chance(0.12)) delay = -1;
      const first = iso(addDays(date, Math.max(1, lead + delay)));
      const schedule = (when, ev) => { if (!poSchedule.has(when)) poSchedule.set(when, []); poSchedule.get(when).push(ev); };
      const roll = rng.next();
      if (roll < 0.13) {
        schedule(first, { po, fraction: rng.between(0.55, 0.85) });
        const second = iso(addDays(new Date(`${first}T00:00:00Z`), rng.int(3, 9)));
        schedule(second, { po, fraction: 1, closeShort: roll < 0.025 });
      } else {
        schedule(first, { po, fraction: 1 });
      }
    };

    const receivePurchases = (date) => {
      const key = iso(date);
      const events = poSchedule.get(key);
      if (!events) return;
      poSchedule.delete(key);
      for (const ev of events) {
        const { po } = ev;
        if (['RECEIVED', 'CANCELLED'].includes(po.status)) continue;
        const items = [];
        for (const l of po.lines) {
          const pending = round4(l.qty - l.received);
          if (pending <= 0) continue;
          let qty = ev.fraction >= 1 ? pending : Math.max(1, Math.floor(l.qty * ev.fraction));
          if (ev.closeShort) qty = Math.floor(pending * 0.4);
          qty = Math.min(qty, pending);
          if (qty > 0) items.push({ l, qty });
        }
        const by = rng.pick(operators);
        const at = stamp('receipts');
        const receiptNo = `${po.number}-R${po.receipts.length + 1}`;
        const doc = `FAC-${po.supplier.code.slice(5, 8)}-${rng.int(10000, 99999)}`;
        const receipt = { id: uid(), po, number: receiptNo, doc, at, by, items: [] };
        for (const { l, qty } of items) {
          const ms = stM[l.m.idx][0];
          ms.on = round4(ms.on + qty);
          l.received = round4(l.received + qty);
          onOrderM[l.m.idx] = Math.max(0, round4(onOrderM[l.m.idx] - qty));
          receipt.items.push({ l, qty });
          movement({
            material_id: l.m.id, warehouse_id: W[0].warehouse_id, movement_type: 'RECEIPT', quantity: qty, balance_after: ms.on,
            unit_cost_at_time: l.cost, reference_type: 'PURCHASE', reference_id: po.id, document_number: doc, moved_at: at, moved_by: by,
            notes: `Recepción ${receiptNo} de la orden ${po.number}`,
          });
        }
        if (items.length === 0) continue;
        po.receipts.push(receipt);
        out.receipts.push(receipt);
        let status = 'PARTIALLY_RECEIVED';
        const changes = {
          receipt: { number: receiptNo, supplier_document: doc, items: items.map(({ l, qty }) => ({ sku: l.m.sku, name: l.m.name, unit: l.m.unit, quantity: qty })) },
        };
        if (ev.closeShort) {
          const notReceived = [];
          for (const l of po.lines) {
            const pending = round4(l.qty - l.received);
            if (pending > 0) { notReceived.push({ sku: l.m.sku, name: l.m.name, unit: l.m.unit, quantity: pending }); onOrderM[l.m.idx] = Math.max(0, round4(onOrderM[l.m.idx] - pending)); l.qty = l.received; }
          }
          changes.closed_short = { items: notReceived, total: { old: null, new: null } };
          status = 'RECEIVED';
        } else if (po.lines.every((l) => round4(l.qty - l.received) <= 0)) {
          status = 'RECEIVED';
        }
        changes.status = { old: po.status, new: status };
        po.status = status;
        if (status === 'RECEIVED') { po.receivedDate = key; openPOs.splice(openPOs.indexOf(po), 1); }
        poAudit(po, 'UPDATE', changes, by, at);
      }
    };

    const adjustments = (date) => {
      if (isSunday(date) || !rng.chance(0.16)) return;
      const key = iso(date);
      const by = rng.pick(managers);
      if (rng.chance(0.7)) {
        const p = rng.pick(P);
        const w = rng.pick([0, 0, 1, 2]);
        const s = stP[p.idx][w];
        const spare = Math.floor(s.on - s.res);
        if (spare < 1) return;
        const qty = Math.min(spare, rng.int(1, 2));
        const reason = rng.pick(['DAMAGED', 'DAMAGED', 'LOST', 'COUNT_CORRECTION']);
        s.on = round4(s.on - qty);
        s.lastOut = stamp('adjust');
        movement({
          product_id: p.id, category_id: p.categoryId, warehouse_id: W[w].warehouse_id, movement_type: 'ADJUSTMENT_OUT', reason_code: reason,
          quantity: qty, balance_after: s.on, unit_cost_at_time: prodCostAt(p, key), moved_at: s.lastOut, moved_by: by,
          notes: reason === 'DAMAGED' ? 'Daño en maniobra de almacén' : reason === 'LOST' ? 'Faltante detectado' : 'Ajuste tras conteo cíclico',
        });
      } else {
        const m = rng.pick(M);
        const ms = stM[m.idx][0];
        const qty = round4(Math.max(0.0001, Math.min(ms.on * 0.02, m.rq * 0.05)));
        if (ms.on < qty * 2) return;
        ms.on = round4(ms.on - qty);
        movement({
          material_id: m.id, warehouse_id: W[0].warehouse_id, movement_type: 'ADJUSTMENT_OUT', reason_code: 'SCRAP', quantity: qty,
          balance_after: ms.on, unit_cost_at_time: matCostAt(m, key), moved_at: stamp('adjust'), moved_by: by, notes: 'Merma de corte y manejo',
        });
      }
    };

    const snapshot = (key) => {
      for (const p of P) for (let w = 0; w < 3; w++) {
        const s = stP[p.idx][w];
        out.snapshots.push({ snapshot_date: key, warehouse_id: W[w].warehouse_id, product_id: p.id, material_id: null, quantity_on_hand: s.on, quantity_reserved: round4(s.res) });
      }
      for (const m of M) for (let w = 0; w < 3; w++) {
        out.snapshots.push({ snapshot_date: key, warehouse_id: W[w].warehouse_id, product_id: null, material_id: m.id, quantity_on_hand: stM[m.idx][w].on, quantity_reserved: 0 });
      }
    };

    for (const f of FORCED_BATCHES) {
      const p = P.find((x) => x.sku === f.sku);
      if (p) productionQueue.push({ p, qty: f.qty, due: iso(addDays(END, -f.daysBeforeEnd)), forced: true });
    }

    const peakVolume = [0, 0, 0];
    for (let t = 0; t < DAYS; t++) {
      const date = addDays(START, t);
      dayKey = iso(date);
      clock = {};
      const cal = calendar.get(dayKey) || { is_holiday: false, event_name: null };

      receivePurchases(date);
      completeProduction(date);
      newOrders(date, cal);
      confirmBacklog(date);
      shipOrders(date);
      deliverOrders(date);
      transfers(date);
      adjustments(date);
      reviewPurchasing(date);
      planProduction(date);
      snapshot(dayKey);

      for (let w = 0; w < 3; w++) {
        const vol = P.reduce((s, p) => s + stP[p.idx][w].on * p.vol, 0) + (w === 0 ? M.reduce((s, m) => s + stM[m.idx][0].on * m.vol, 0) : 0);
        if (t >= 60) peakVolume[w] = Math.max(peakVolume[w], vol);
      }
    }
    console.log(`Simulación lista en ${((Date.now() - t0) / 1000).toFixed(1)} s: ${out.salesOrders.length} órdenes de venta, ${out.purchaseOrders.length} de compra, ${out.movements.length} movimientos`);

    {
      dayKey = iso(END);
      clock = {};
      const mk = (m, qty, status, daysAgo) => {
        const link = m.links.find((l) => l.is_preferred) || m.links[0];
        const supplier = suppliers.find((s) => s.supplier_id === link.supplier_id);
        const key = iso(addDays(END, -daysAgo));
        const po = {
          id: uid(), number: `OC-${key.slice(0, 4)}-${pad(++poSeq)}`, supplier, date: key, origin: 'MANUAL', expected: iso(addDays(END, 7)),
          status, createdBy: managers[0], createdAt: stampAt(key, 'orders'), receipts: [], supplierRef: null,
          lines: [{ id: uid(), m, qty, received: 0, cost: round2(Number(link.unit_cost)) }],
          ...(status === 'CANCELLED' ? { cancelledAt: stampAt(iso(addDays(END, -daysAgo + 1)), 'orders'), cancelReason: 'Se consiguió mejor precio con otro proveedor' } : {}),
        };
        out.purchaseOrders.push(po);
        poAudit(po, 'CREATE', {
          supplier: { old: null, new: supplier.name }, origin: { old: null, new: 'MANUAL' },
          total: { old: null, new: round2(qty * po.lines[0].cost * 1.16) }, lines_count: { old: null, new: 1 },
        }, po.createdBy, po.createdAt);
        if (status === 'CANCELLED') poAudit(po, 'UPDATE', { status: { old: 'ORDERED', new: 'CANCELLED' }, cancel_reason: { old: null, new: po.cancelReason } }, po.createdBy, po.cancelledAt);
      };
      mk(M.find((m) => m.sku === 'MAT-PIN-001'), 40, 'DRAFT', 1);
      mk(M.find((m) => m.sku === 'MAT-MDF-002'), 120, 'CANCELLED', 9);
    }

    await client.query('BEGIN');
    await client.query(`TRUNCATE inventory_movements, purchase_receipt_lines, purchase_receipts, purchase_order_lines, purchase_orders,
      sales_return_lines, sales_returns, sales_shipment_lines, sales_shipments, sales_order_lines, sales_orders, stock_snapshots,
      system_alerts, alert_rules, ai_recommendations, ai_generation_runs, ml_insights, ml_predictions, ml_model_runs, audit_log,
      calendar_days`);
    await client.query(`UPDATE inventory_stock SET quantity_on_hand = 0, quantity_reserved = 0, last_entry_at = NULL, last_exit_at = NULL`);
    await client.query(`UPDATE material_stock SET quantity_on_hand = 0, quantity_reserved = 0`);

    await bulkInsert(client, 'calendar_days', { day: 'date', is_holiday: 'boolean', holiday_name: 'text', event_name: 'text' }, [...calendar.values()]);

    for (const p of P) {
      await client.query(`UPDATE products SET standard_cost = $2, list_price = $3, reorder_point = $4, reorder_quantity = $5, updated_at = NOW() WHERE product_id = $1`,
        [p.id, p.stdCost, p.price, p.rop, p.rq]);
    }
    for (const m of M) {
      await client.query(`UPDATE raw_materials SET unit_cost = $2, reorder_point = $3, reorder_quantity = $4, updated_at = NOW() WHERE material_id = $1`,
        [m.id, m.cost, m.rop, m.rq]);
    }
    const finalVolume = [0, 1, 2].map((w) => P.reduce((s, p) => s + stP[p.idx][w].on * p.vol, 0) + (w === 0 ? M.reduce((s, m) => s + stM[m.idx][0].on * m.vol, 0) : 0));
    const targetOcc = [0.74, 0.58, 0.88];
    const capacity = [0, 0, 0];
    for (let w = 0; w < 3; w++) {
      const usable = Math.ceil(Math.max(finalVolume[w] / targetOcc[w], peakVolume[w] * 1.06));
      capacity[w] = usable;
      await client.query(`UPDATE warehouses SET usable_capacity_m3 = $2, total_capacity_m3 = $3, updated_at = NOW() WHERE warehouse_id = $1`,
        [W[w].warehouse_id, usable, Math.ceil(usable * 1.15)]);
    }

    const fmtNum = (v) => (v === null || v === undefined ? null : round4(v));
    const salesRows = out.salesOrders.map((o) => {
      const gross = round2(o.lines.reduce((s, l) => s + l.qty * l.price, 0));
      const disc = round2(o.lines.reduce((s, l) => s + l.qty * l.price * l.disc, 0));
      const tax = round2(round2(gross - disc) * 0.16);
      o.totals = { gross, disc, tax, total: round2(gross - disc + tax) };
      const updated = o.deliveredDate ? `${o.deliveredDate}T17:00:00-07:00` : o.cancelledAt || (o.shipments.length ? o.shipments[o.shipments.length - 1].at : o.confirmedAt || o.createdAt);
      return {
        order_id: o.id, order_number: o.number, customer_id: o.customer.id, status: o.status, channel: o.channel, order_date: o.date,
        promised_date: o.promised, shipped_date: o.shippedDate || null, delivered_date: o.deliveredDate || null, shipping_mode: o.shippingMode,
        subtotal: gross, discount_amount: disc, tax_rate: 0.16, tax_amount: tax, total_amount: o.totals.total, warehouse_id: W[o.wh].warehouse_id,
        cancelled_at: o.cancelledAt || null, cancel_reason: o.cancelReason || null,
        notes: o.project ? 'Proyecto de equipamiento de oficinas' : null, created_by: o.createdBy, created_at: o.createdAt, updated_at: updated,
      };
    });
    await bulkInsert(client, 'sales_orders', {
      order_id: 'uuid', order_number: 'text', customer_id: 'uuid', status: 'text', channel: 'text', order_date: 'date', promised_date: 'date',
      shipped_date: 'date', delivered_date: 'date', shipping_mode: 'text', subtotal: 'numeric', discount_amount: 'numeric', tax_rate: 'numeric',
      tax_amount: 'numeric', total_amount: 'numeric', warehouse_id: 'uuid', cancelled_at: 'timestamptz', cancel_reason: 'text', notes: 'text',
      created_by: 'uuid', created_at: 'timestamptz', updated_at: 'timestamptz',
    }, salesRows);

    const lineRows = [];
    for (const o of out.salesOrders) {
      for (const l of o.lines) {
        lineRows.push({
          line_id: l.id, order_id: o.id, product_id: l.p.id, quantity_ordered: l.qty, quantity_delivered: l.delivered, quantity_returned: l.returned,
          unit_price: l.price, discount_pct: l.disc, benefit_per_unit: round2(l.price - prodCostAt(l.p, o.date)), category_id: l.p.categoryId,
        });
      }
    }
    await bulkInsert(client, 'sales_order_lines', {
      line_id: 'uuid', order_id: 'uuid', product_id: 'uuid', quantity_ordered: 'numeric', quantity_delivered: 'numeric', quantity_returned: 'numeric',
      unit_price: 'numeric', discount_pct: 'numeric', benefit_per_unit: 'numeric', category_id: 'uuid',
    }, lineRows);

    await bulkInsert(client, 'sales_shipments', { shipment_id: 'uuid', order_id: 'uuid', shipment_number: 'text', shipped_at: 'timestamptz', shipped_by: 'uuid', notes: 'text' },
      out.shipments.map((s) => ({ shipment_id: s.id, order_id: s.order.id, shipment_number: s.number, shipped_at: s.at, shipped_by: s.by, notes: s.notes })));
    await bulkInsert(client, 'sales_shipment_lines', { shipment_id: 'uuid', line_id: 'uuid', quantity: 'numeric' },
      out.shipments.flatMap((s) => s.items.map((i) => ({ shipment_id: s.id, line_id: i.l.id, quantity: i.qty }))));
    await bulkInsert(client, 'sales_returns', { return_id: 'uuid', order_id: 'uuid', return_number: 'text', reason_code: 'text', returned_at: 'timestamptz', returned_by: 'uuid', notes: 'text' },
      out.returns.map((r) => ({ return_id: r.id, order_id: r.order.id, return_number: r.number, reason_code: r.reason, returned_at: r.at, returned_by: r.by, notes: null })));
    await bulkInsert(client, 'sales_return_lines', { return_id: 'uuid', line_id: 'uuid', quantity: 'numeric' },
      out.returns.flatMap((r) => r.items.map((i) => ({ return_id: r.id, line_id: i.l.id, quantity: i.qty }))));

    const poRows = out.purchaseOrders.map((po) => {
      const subtotal = round2(po.lines.reduce((s, l) => s + l.qty * l.cost, 0));
      const tax = round2(subtotal * 0.16);
      return {
        order_id: po.id, order_number: po.number, supplier_id: po.supplier.supplier_id, status: po.status, origin: po.origin, order_date: po.date,
        expected_date: po.expected, received_date: po.receivedDate || null, warehouse_id: W[0].warehouse_id, supplier_reference: po.supplierRef,
        notes: null, subtotal, tax_rate: 0.16, tax_amount: tax, total_amount: round2(subtotal + tax), cancelled_at: po.cancelledAt || null,
        cancel_reason: po.cancelReason || null, created_by: po.createdBy, created_at: po.createdAt,
        updated_at: po.receipts.length ? po.receipts[po.receipts.length - 1].at : po.cancelledAt || po.createdAt,
      };
    });
    await bulkInsert(client, 'purchase_orders', {
      order_id: 'uuid', order_number: 'text', supplier_id: 'uuid', status: 'text', origin: 'text', order_date: 'date', expected_date: 'date', received_date: 'date',
      warehouse_id: 'uuid', supplier_reference: 'text', notes: 'text', subtotal: 'numeric', tax_rate: 'numeric', tax_amount: 'numeric', total_amount: 'numeric',
      cancelled_at: 'timestamptz', cancel_reason: 'text', created_by: 'uuid', created_at: 'timestamptz', updated_at: 'timestamptz',
    }, poRows);
    await bulkInsert(client, 'purchase_order_lines', { line_id: 'uuid', order_id: 'uuid', material_id: 'uuid', quantity_ordered: 'numeric', quantity_received: 'numeric', unit_cost: 'numeric' },
      out.purchaseOrders.flatMap((po) => po.lines.map((l) => ({ line_id: l.id, order_id: po.id, material_id: l.m.id, quantity_ordered: l.qty, quantity_received: l.received, unit_cost: l.cost }))));
    await bulkInsert(client, 'purchase_receipts', { receipt_id: 'uuid', order_id: 'uuid', receipt_number: 'text', warehouse_id: 'uuid', supplier_document: 'text', received_at: 'timestamptz', received_by: 'uuid', notes: 'text' },
      out.receipts.map((r) => ({ receipt_id: r.id, order_id: r.po.id, receipt_number: r.number, warehouse_id: W[0].warehouse_id, supplier_document: r.doc, received_at: r.at, received_by: r.by, notes: null })));
    await bulkInsert(client, 'purchase_receipt_lines', { receipt_id: 'uuid', line_id: 'uuid', quantity: 'numeric' },
      out.receipts.flatMap((r) => r.items.map((i) => ({ receipt_id: r.id, line_id: i.l.id, quantity: i.qty }))));

    await bulkInsert(client, 'inventory_movements', {
      movement_id: 'uuid', product_id: 'uuid', material_id: 'uuid', category_id: 'uuid', warehouse_id: 'uuid', warehouse_dest_id: 'uuid', movement_type: 'text',
      reason_code: 'text', quantity: 'numeric', balance_after: 'numeric', balance_after_dest: 'numeric', unit_cost_at_time: 'numeric', reference_type: 'text',
      reference_id: 'uuid', document_number: 'text', moved_at: 'timestamptz', moved_by: 'uuid', notes: 'text',
    }, out.movements);

    const stockRows = [];
    for (const p of P) for (let w = 0; w < 3; w++) stockRows.push({ product_id: p.id, warehouse_id: W[w].warehouse_id, on: stP[p.idx][w].on, res: round4(stP[p.idx][w].res), li: stP[p.idx][w].lastIn, lo: stP[p.idx][w].lastOut });
    await client.query(`
      UPDATE inventory_stock s SET quantity_on_hand = x.on_hand, quantity_reserved = x.res, last_entry_at = x.li, last_exit_at = x.lo, last_updated = NOW()
      FROM jsonb_to_recordset($1::jsonb) AS x(product_id uuid, warehouse_id uuid, on_hand numeric, res numeric, li timestamptz, lo timestamptz)
      WHERE s.product_id = x.product_id AND s.warehouse_id = x.warehouse_id`,
      [JSON.stringify(stockRows.map((r) => ({ ...r, on_hand: r.on })))]);
    const mStockRows = [];
    for (const m of M) for (let w = 0; w < 3; w++) mStockRows.push({ material_id: m.id, warehouse_id: W[w].warehouse_id, on_hand: stM[m.idx][w].on });
    await client.query(`
      UPDATE material_stock s SET quantity_on_hand = x.on_hand, last_updated = NOW()
      FROM jsonb_to_recordset($1::jsonb) AS x(material_id uuid, warehouse_id uuid, on_hand numeric)
      WHERE s.material_id = x.material_id AND s.warehouse_id = x.warehouse_id`, [JSON.stringify(mStockRows)]);

    await bulkInsert(client, 'stock_snapshots', {
      snapshot_date: 'date', warehouse_id: 'uuid', product_id: 'uuid', material_id: 'uuid', quantity_on_hand: 'numeric', quantity_reserved: 'numeric',
    }, out.snapshots);
    await bulkInsert(client, 'audit_log', {
      entity_type: 'text', entity_id: 'uuid', entity_label: 'text', action: 'text', changes: 'jsonb', changed_by: 'uuid', changed_at: 'timestamptz',
    }, out.audit);

    await client.query(`SELECT setval('sales_order_seq', $1, true)`, [Math.max(soSeq, 1)]);
    await client.query(`SELECT setval('purchase_order_seq', $1, true)`, [Math.max(poSeq, 1)]);

    await client.query(`
      UPDATE sales_orders so SET
        subtotal = ROUND(t.gross, 2), discount_amount = ROUND(t.disc, 2),
        tax_amount = ROUND(ROUND(t.gross - t.disc, 2) * so.tax_rate, 2),
        total_amount = ROUND(t.gross - t.disc, 2) + ROUND(ROUND(t.gross - t.disc, 2) * so.tax_rate, 2)
      FROM (SELECT order_id, SUM(quantity_ordered * unit_price) AS gross, SUM(quantity_ordered * unit_price * discount_pct) AS disc
            FROM sales_order_lines GROUP BY order_id) t
      WHERE so.order_id = t.order_id`);
    await client.query(`
      UPDATE purchase_orders po SET
        subtotal = ROUND(t.gross, 2), tax_amount = ROUND(ROUND(t.gross, 2) * po.tax_rate, 2),
        total_amount = ROUND(t.gross, 2) + ROUND(ROUND(t.gross, 2) * po.tax_rate, 2)
      FROM (SELECT order_id, SUM(quantity_ordered * unit_cost) AS gross FROM purchase_order_lines GROUP BY order_id) t
      WHERE po.order_id = t.order_id`);
    await client.query(`
      UPDATE suppliers s SET on_time_delivery_rate = t.rate
      FROM (SELECT supplier_id, ROUND(AVG(CASE WHEN received_date <= expected_date THEN 1.0 ELSE 0.0 END), 3) AS rate
            FROM purchase_orders WHERE status = 'RECEIVED' AND expected_date IS NOT NULL AND received_date IS NOT NULL GROUP BY supplier_id) t
      WHERE s.supplier_id = t.supplier_id`);
    await client.query('COMMIT');

    const checks = await q(`
      WITH mv AS (
        SELECT COALESCE(product_id, material_id) AS item, product_id IS NOT NULL AS is_prod, warehouse_id AS wh,
               SUM(CASE WHEN movement_type IN ('RECEIPT','ADJUSTMENT_IN','RETURN_CUSTOMER') THEN quantity ELSE -quantity END) AS delta
        FROM inventory_movements GROUP BY 1, 2, 3
        UNION ALL
        SELECT COALESCE(product_id, material_id), product_id IS NOT NULL, warehouse_dest_id, SUM(quantity)
        FROM inventory_movements WHERE movement_type = 'TRANSFER' GROUP BY 1, 2, 3
      ), net AS (SELECT item, is_prod, wh, SUM(delta) AS expected FROM mv GROUP BY 1, 2, 3)
      SELECT
        (SELECT COUNT(*) FROM net n JOIN inventory_stock s ON s.product_id = n.item AND s.warehouse_id = n.wh WHERE n.is_prod AND ABS(s.quantity_on_hand - n.expected) > 0.0005) AS bad_products,
        (SELECT COUNT(*) FROM net n JOIN material_stock s ON s.material_id = n.item AND s.warehouse_id = n.wh WHERE NOT n.is_prod AND ABS(s.quantity_on_hand - n.expected) > 0.0005) AS bad_materials,
        (SELECT COUNT(*) FROM sales_order_lines l WHERE l.quantity_delivered <> COALESCE((SELECT SUM(sl.quantity) FROM sales_shipment_lines sl WHERE sl.line_id = l.line_id), 0)) AS bad_shipments,
        (SELECT COUNT(*) FROM purchase_order_lines l WHERE l.quantity_received <> COALESCE((SELECT SUM(rl.quantity) FROM purchase_receipt_lines rl WHERE rl.line_id = l.line_id), 0)) AS bad_receipts,
        (SELECT COUNT(*) FROM inventory_stock WHERE quantity_reserved > quantity_on_hand) AS bad_reserved,
        (SELECT COUNT(*) FROM inventory_stock s WHERE quantity_reserved <> COALESCE((
            SELECT SUM(l.quantity_ordered - l.quantity_delivered) FROM sales_order_lines l JOIN sales_orders o ON o.order_id = l.order_id
            WHERE l.product_id = s.product_id AND o.warehouse_id = s.warehouse_id AND o.status IN ('CONFIRMED','PARTIALLY_SHIPPED')), 0)) AS bad_reservations`);
    const c = checks[0];
    const problems = Object.entries(c).filter(([, v]) => Number(v) > 0);
    console.log('Verificación de integridad:', problems.length === 0 ? 'OK (existencias = suma de movimientos; envíos, recepciones y reservas cuadran)' : JSON.stringify(c));

    const summary = (await q(`
      SELECT (SELECT COUNT(*) FROM sales_orders) so, (SELECT COUNT(*) FROM sales_orders WHERE status='DELIVERED') delivered,
             (SELECT COUNT(*) FROM sales_orders WHERE status='CANCELLED') cancelled, (SELECT COUNT(*) FROM sales_orders WHERE status='DRAFT') draft,
             (SELECT COUNT(*) FROM sales_orders WHERE status IN ('CONFIRMED','PARTIALLY_SHIPPED')) open_so,
             (SELECT ROUND(SUM(total_amount)) FROM sales_orders WHERE status IN ('SHIPPED','DELIVERED','PARTIALLY_SHIPPED')) revenue,
             (SELECT COUNT(*) FROM purchase_orders) po, (SELECT COUNT(*) FROM purchase_orders WHERE status IN ('ORDERED','PARTIALLY_RECEIVED')) open_po,
             (SELECT COUNT(*) FROM inventory_movements) mv, (SELECT COUNT(*) FROM stock_snapshots) snaps, (SELECT COUNT(*) FROM audit_log) aud`))[0];
    console.log(`Ventas: ${summary.so} órdenes (${summary.delivered} entregadas, ${summary.cancelled} canceladas, ${summary.open_so} por surtir, ${summary.draft} en borrador) · ingreso ≈ $${Number(summary.revenue).toLocaleString('es-MX')}`);
    console.log(`Compras: ${summary.po} órdenes (${summary.open_po} en camino) · movimientos: ${summary.mv} · snapshots: ${summary.snaps} · bitácora: ${summary.aud}`);
    console.log(`Periodo: ${iso(START)} a ${iso(END)} (${DAYS} días, semilla ${SEED})`);
    console.log('Ocupación final de almacenes:', [0, 1, 2].map((w) => `${W[w].code} ${(100 * finalVolume[w] / Math.max(1, Math.ceil(Math.max(finalVolume[w] / targetOcc[w], peakVolume[w] * 1.06)))).toFixed(0)}%`).join(' · '));
    console.log('Usuarios de ejemplo (contraseña Inventario2026): gerente@, gerente2@, operador1@, operador2@, consulta@inventory.com');
    console.log(`Tiempo total: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* sin transacción abierta */ }
    console.error('Error en el seed de historia:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

run();
