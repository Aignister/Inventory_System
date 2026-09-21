export const IconButton = ({ children, onClick, label, danger = false, className = '' }) => (
  <button
    onClick={onClick}
    aria-label={label}
    title={label}
    className={`rounded p-1.5 text-text-secondary transition-colors hover:bg-bg-elevated ${
      danger ? 'hover:text-danger' : 'hover:text-text-primary'
    } ${className}`}
  >
    {children}
  </button>
);