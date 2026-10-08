const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const compact = (v) => {
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}k`;
  return `$${Math.round(v)}`;
};

const full = (v) => `$${Number(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const niceMax = (max) => {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((m) => m * pow >= max);
  return step * pow;
};

export function SalesChart({ data }) {
  const W = 560, H = 210, PAD = { top: 22, right: 8, bottom: 28, left: 46 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const top = niceMax(Math.max(...data.map((d) => d.net), 0));
  const slot = innerW / data.length;
  const barW = Math.min(52, slot * 0.6);
  const ticks = [0, 0.5, 1].map((t) => t * top);
  const lastIndex = data.length - 1;
  const allZero = data.every((d) => d.net === 0);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Venta neta por mes, últimos 6 meses">
      {ticks.map((t) => {
        const y = PAD.top + innerH - (t / top) * innerH;
        return (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} className="stroke-bg-border" strokeWidth="1" strokeDasharray={t === 0 ? '0' : '3 4'} />
            <text x={PAD.left - 8} y={y + 4} textAnchor="end" className="fill-text-secondary" fontSize="10">{compact(t)}</text>
          </g>
        );
      })}

      {data.map((d, i) => {
        const h = (d.net / top) * innerH;
        const x = PAD.left + slot * i + (slot - barW) / 2;
        const y = PAD.top + innerH - h;
        const [yy, mm] = d.month.split('-');
        const current = i === lastIndex;
        return (
          <g key={d.month}>
            <title>{`${MONTHS[Number(mm) - 1]} ${yy}: ${full(d.net)} · ${d.orders} orden(es)`}</title>
            <rect x={x} y={y} width={barW} height={Math.max(h, d.net > 0 ? 2 : 0)} rx="3" className={current ? 'fill-accent' : 'fill-accent/45'} />
            {d.net > 0 && <text x={x + barW / 2} y={y - 6} textAnchor="middle" className="fill-text-primary" fontSize="10">{compact(d.net)}</text>}
            <text x={x + barW / 2} y={H - 9} textAnchor="middle" className={current ? 'fill-text-primary' : 'fill-text-secondary'} fontSize="11">{MONTHS[Number(mm) - 1]}</text>
          </g>
        );
      })}

      {allZero && (
        <text x={W / 2} y={H / 2} textAnchor="middle" className="fill-text-secondary" fontSize="12">Sin ventas en los últimos 6 meses</text>
      )}
    </svg>
  );
}
