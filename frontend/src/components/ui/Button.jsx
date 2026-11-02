const Button = ({
  children,
  variant  = 'primary',
  size     = 'md',
  disabled = false,
  loading  = false,
  onClick,
  type     = 'button',
  className = '',
}) => {
  const base = `
    inline-flex items-center justify-center gap-2
    font-medium rounded transition-colors duration-150
    focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-bg-primary
    disabled:opacity-40 disabled:cursor-not-allowed
  `;

  const variants = {
    primary:   'bg-accent text-on-accent hover:bg-accent-hover focus:ring-accent',
    secondary: 'bg-bg-elevated border border-bg-border text-text-primary hover:bg-bg-border focus:ring-bg-border',
    danger:    'bg-danger text-white hover:brightness-110 focus:ring-danger',
    ghost:     'text-text-secondary hover:text-text-primary hover:bg-bg-elevated focus:ring-bg-border',
  };

  const sizes = {
    sm: 'text-xs px-3 py-1.5',
    md: 'text-sm px-4 py-2',
    lg: 'text-sm px-5 py-2.5',
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {loading && (
        <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
        </svg>
      )}
      {children}
    </button>
  );
};

export default Button;