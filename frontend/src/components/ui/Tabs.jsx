export const Tabs = ({ tabs, active, onChange }) => (
  <div className="flex gap-1 border-b border-bg-border">
    {tabs.map((tab) => (
      <button
        key={tab.value}
        onClick={() => onChange(tab.value)}
        className={`
          -mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors
          ${active === tab.value
            ? 'border-accent text-accent'
            : 'border-transparent text-text-secondary hover:text-text-primary'
          }
        `}
      >
        {tab.label}
      </button>
    ))}
  </div>
);