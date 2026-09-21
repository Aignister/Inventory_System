const ProgressBar = ({ value, max = 100, showLabel = true, size = 'md', className = '' }) => {
  const pct = Math.min(Math.max((value / max) * 100, 0), 100);

  const trackColor =
    pct >= 80 ? 'bg-danger'
  : pct >= 60 ? 'bg-warning'
  : 'bg-success';

  const heights = { sm: 'h-1', md: 'h-2', lg: 'h-3' };

  return (
    <div className={`w-full ${className}`}>
      {showLabel && (
        <div className="flex justify-between items-center mb-1.5">
          <span className="text-xs text-text-secondary">Ocupación</span>
          <span className={`text-xs font-mono font-medium ${
            pct >= 80 ? 'text-danger' : pct >= 60 ? 'text-warning' : 'text-success'
          }`}>
            {pct.toFixed(1)}%
          </span>
        </div>
      )}
      <div className={`w-full ${heights[size]} bg-bg-elevated rounded-full overflow-hidden`}>
        <div
          className={`${heights[size]} ${trackColor} rounded-full transition-all duration-500`}
          style={{ width: `${pct}%` }}
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        />
      </div>
    </div>
  );
};

export default ProgressBar;