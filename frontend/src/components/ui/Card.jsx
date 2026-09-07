export const Card = ({ children, className = '' }) => (
  <div className={`
    bg-bg-surface border border-bg-border rounded-lg
    ${className}
  `}>
    {children}
  </div>
);

export const CardHeader = ({ children, className = '' }) => (
  <div className={`
    px-5 py-4 border-b border-bg-border
    flex items-center justify-between
    ${className}
  `}>
    {children}
  </div>
);

export const CardTitle = ({ children, className = '' }) => (
  <h3 className={`text-sm font-semibold text-text-primary ${className}`}>
    {children}
  </h3>
);

export const CardBody = ({ children, className = '' }) => (
  <div className={`px-5 py-4 ${className}`}>
    {children}
  </div>
);