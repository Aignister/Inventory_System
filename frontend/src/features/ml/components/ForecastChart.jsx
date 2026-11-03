const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DAY_MS = 24 * 60 * 60 * 1000;
const FUTURE_WEEKS = 30 / 7;

const niceMax = (max) => {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((m) => m * pow >= max);
  return step * pow;
};

const fmt = (v) => Number(v).toLocaleString('es-MX', { maximumFractionDigits: 1 });
const day = (v) => new Date(v).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });

export function ForecastChart({ history, predictions, asOf, unit }) {
  const W = 760, H = 240, PAD = { top: 16, right: 12, bottom: 30, left: 40 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;

  const p7 = predictions.find((p) => p.horizon_days === 7);
  const p30 = predictions.find((p) => p.horizon_days === 30);
  const weekly = (v) => (Number(v) * 7) / 30;

  const slots = history.length + FUTURE_WEEKS;
  const slot = innerW / slots;
  const barW = slot * 0.7;
  const top = niceMax(Math.max(
    ...history.map((h) => h.qty),
    p7 ? Number(p7.confidence_upper) : 0,
    p30 ? weekly(p30.confidence_upper) : 0,
  ));
  const y = (v) => PAD.top + innerH - (Number(v) / top) * innerH;
  const ticks = [0, 0.5, 1].map((t) => t * top);

  const last = history.length - 1;
  const partialDays = last >= 0
    ? Math.min(7, Math.round((new Date(asOf) - new Date(history[last].week_start)) / DAY_MS) + 1)
    : 7;
  const futureX = PAD.left + slot * history.length;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Demanda semanal histórica y pronóstico">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-bg-border" strokeWidth="1" strokeDasharray={t === 0 ? '0' : '3 4'} />
          <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="fill-text-secondary" fontSize="10">{fmt(t)}</text>
        </g>
      ))}

      {history.map((h, i) => {
        const x = PAD.left + slot * i + (slot - barW) / 2;
        const partial = i === last && partialDays < 7;
        const d = new Date(h.week_start);
        const newMonth = i === 0 || new Date(history[i - 1].week_start).getMonth() !== d.getMonth();
        return (
          <g key={h.week_start}>
            <title>{`Semana del ${day(h.week_start)}: ${fmt(h.qty)} ${unit}${partial ? ` (parcial: ${partialDays} de 7 días)` : ''}`}</title>
            <rect
              x={x} y={y(h.qty)} width={barW} height={Math.max(PAD.top + innerH - y(h.qty), h.qty > 0 ? 1.5 : 0)} rx="2"
              className={partial ? 'fill-text-secondary/30' : 'fill-text-secondary/60'}
            />
            {newMonth && (
              <text x={x} y={H - 10} className="fill-text-secondary" fontSize="10">{MONTHS[d.getMonth()]}</text>
            )}
          </g>
        );
      })}

      <line x1={futureX} x2={futureX} y1={PAD.top} y2={PAD.top + innerH} className="stroke-text-secondary" strokeWidth="1" strokeDasharray="2 3" />
      <text x={futureX + 4} y={PAD.top + 10} className="fill-text-secondary" fontSize="10">pronóstico</text>

      {p30 && (
        <g>
          <title>{`Próximos 30 días: ${fmt(p30.predicted_demand)} ${unit} (${fmt(p30.confidence_lower)}–${fmt(p30.confidence_upper)}), ≈ ${fmt(weekly(p30.predicted_demand))} por semana`}</title>
          <rect
            x={futureX} y={y(weekly(p30.confidence_upper))} width={slot * FUTURE_WEEKS}
            height={y(weekly(p30.confidence_lower)) - y(weekly(p30.confidence_upper))}
            className="fill-accent/15"
          />
          <line
            x1={futureX} x2={futureX + slot * FUTURE_WEEKS} y1={y(weekly(p30.predicted_demand))} y2={y(weekly(p30.predicted_demand))}
            className="stroke-accent" strokeWidth="1.5" strokeDasharray="5 3"
          />
        </g>
      )}

      {p7 && (() => {
        const x = futureX + (slot - barW) / 2;
        const cx = x + barW / 2;
        return (
          <g>
            <title>{`Próximos 7 días: ${fmt(p7.predicted_demand)} ${unit} (${fmt(p7.confidence_lower)}–${fmt(p7.confidence_upper)})`}</title>
            <rect x={x} y={y(p7.predicted_demand)} width={barW} height={PAD.top + innerH - y(p7.predicted_demand)} rx="2" className="fill-accent" />
            <line x1={cx} x2={cx} y1={y(p7.confidence_upper)} y2={y(p7.confidence_lower)} className="stroke-text-primary" strokeWidth="1.5" />
            <line x1={cx - 4} x2={cx + 4} y1={y(p7.confidence_upper)} y2={y(p7.confidence_upper)} className="stroke-text-primary" strokeWidth="1.5" />
            <line x1={cx - 4} x2={cx + 4} y1={y(p7.confidence_lower)} y2={y(p7.confidence_lower)} className="stroke-text-primary" strokeWidth="1.5" />
          </g>
        );
      })()}

      <text x={futureX + (slot * FUTURE_WEEKS) / 2} y={H - 10} textAnchor="middle" className="fill-text-primary" fontSize="10">próx. 30 d</text>
    </svg>
  );
}

export const ForecastLegend = () => (
  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-secondary">
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-text-secondary/60" /> Demanda semanal real</span>
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-text-secondary/30" /> Semana en curso (parcial)</span>
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent" /> Próximos 7 días, con intervalo del 80 %</span>
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-accent/15 ring-1 ring-accent/40" /> Próximos 30 días como ritmo semanal y su banda</span>
  </div>
);
