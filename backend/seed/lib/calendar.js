// Calendario comercial de México: feriados oficiales y eventos que mueven la demanda.
// Lo usa el seed (para simular ventas) y se guarda en calendar_days (para que el ML use las mismas variables).

const iso = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

// n-ésimo lunes (1-based) de un mes
const nthMonday = (y, m, n) => {
  const first = utc(y, m, 1);
  const offset = (8 - first.getUTCDay()) % 7;          // días hasta el primer lunes
  return addDays(first, offset + (n - 1) * 7);
};

const lastMonday = (y, m) => {
  const last = utc(y, m + 1, 0);
  return addDays(last, -((last.getUTCDay() + 6) % 7));
};

// Domingo de Pascua (algoritmo gregoriano anónimo)
const easter = (y) => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(y, month, day);
};

const buildCalendar = (fromYear, toYear) => {
  const days = new Map();
  const mark = (d, patch) => {
    const key = iso(d);
    days.set(key, { day: key, is_holiday: false, holiday_name: null, event_name: null, ...days.get(key), ...patch });
  };

  for (let y = fromYear; y <= toYear; y++) {
    mark(utc(y, 1, 1), { is_holiday: true, holiday_name: 'Año Nuevo' });
    mark(nthMonday(y, 2, 1), { is_holiday: true, holiday_name: 'Día de la Constitución' });
    mark(nthMonday(y, 3, 3), { is_holiday: true, holiday_name: 'Natalicio de Benito Juárez' });
    mark(utc(y, 5, 1), { is_holiday: true, holiday_name: 'Día del Trabajo' });
    mark(utc(y, 9, 16), { is_holiday: true, holiday_name: 'Día de la Independencia' });
    const revolution = nthMonday(y, 11, 3);
    mark(revolution, { is_holiday: true, holiday_name: 'Día de la Revolución' });
    mark(utc(y, 12, 25), { is_holiday: true, holiday_name: 'Navidad' });

    // Semana Santa: lunes a sábado previos al domingo de Pascua (jueves y viernes se chambea poco)
    const pascua = easter(y);
    for (let i = 6; i >= 1; i--) mark(addDays(pascua, -i), { event_name: 'SEMANA_SANTA' });
    mark(addDays(pascua, -3), { is_holiday: true, holiday_name: 'Jueves Santo', event_name: 'SEMANA_SANTA' });
    mark(addDays(pascua, -2), { is_holiday: true, holiday_name: 'Viernes Santo', event_name: 'SEMANA_SANTA' });

    // Hot Sale: desde el último lunes de mayo, 9 días
    const hot = lastMonday(y, 5);
    for (let i = 0; i < 9; i++) mark(addDays(hot, i), { event_name: 'HOT_SALE' });

    // Regreso a clases: 10 de agosto al 5 de septiembre
    for (let d = utc(y, 8, 10); d <= utc(y, 9, 5); d = addDays(d, 1)) mark(d, { event_name: 'REGRESO_A_CLASES' });

    // El Buen Fin: viernes a lunes del fin de semana largo de noviembre
    for (let i = -3; i <= 0; i++) mark(addDays(revolution, i), { event_name: 'BUEN_FIN' });

    // Cierre de año: 15 al 31 de diciembre
    for (let d = utc(y, 12, 15); d <= utc(y, 12, 31); d = addDays(d, 1)) {
      const prev = days.get(iso(d));
      mark(d, { event_name: prev?.event_name || 'FIN_DE_ANO' });
    }
  }
  // todos los días del rango (los no marcados son días normales): así la tabla indica con certeza hasta dónde hay calendario
  for (let d = utc(fromYear, 1, 1); d <= utc(toYear, 12, 31); d = addDays(d, 1)) {
    const key = iso(d);
    if (!days.has(key)) days.set(key, { day: key, is_holiday: false, holiday_name: null, event_name: null });
  }
  return new Map([...days.entries()].sort(([x], [y]) => (x < y ? -1 : 1)));
};

module.exports = { buildCalendar, iso, utc, addDays };
