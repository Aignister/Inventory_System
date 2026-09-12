export const Input = ({
  label,
  error,
  type       = 'text',
  placeholder,
  value,
  onChange,
  disabled   = false,
  required   = false,
  className  = '',
  leftIcon,
  rightIcon,
  ...props
}) => {
  const inputClass = `
    w-full bg-bg-elevated border rounded px-3 py-2
    text-sm text-text-primary placeholder:text-text-secondary
    focus:outline-none focus:ring-1 transition-colors
    disabled:opacity-40 disabled:cursor-not-allowed
    ${leftIcon ? 'pl-9' : ''}
    ${rightIcon ? 'pr-9' : ''}
    ${error
      ? 'border-danger focus:border-danger focus:ring-danger'
      : 'border-bg-border focus:border-accent focus:ring-accent'
    }
  `;

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label className="text-xs font-medium text-text-secondary">
          {label}
          {required && <span className="text-danger ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary">
            {leftIcon}
          </span>
        )}
        <input
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled}
          className={inputClass}
          {...props}
        />
        {rightIcon && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2">
            {rightIcon}
          </span>
        )}
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
};

export const Select = ({
  label,
  error,
  value,
  onChange,
  options   = [],
  disabled  = false,
  required  = false,
  className = '',
}) => {
  const selectClass = `
    w-full bg-bg-elevated border rounded px-3 py-2
    text-sm text-text-primary
    focus:outline-none focus:ring-1 transition-colors
    disabled:opacity-40 disabled:cursor-not-allowed
    ${error
      ? 'border-danger focus:border-danger focus:ring-danger'
      : 'border-bg-border focus:border-accent focus:ring-accent'
    }
  `;

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label className="text-xs font-medium text-text-secondary">
          {label}
          {required && <span className="text-danger ml-1">*</span>}
        </label>
      )}
      <select value={value} onChange={onChange} disabled={disabled} className={selectClass}>
        {options.map(opt => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
};
