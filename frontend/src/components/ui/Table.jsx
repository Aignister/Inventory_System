export const Table = ({
  columns  = [],
  data     = [],
  loading  = false,
  emptyMsg = 'Sin datos',
  keyField = 'id',
  onRowClick,
  sortKey,
  sortDir = 'asc',
  onSort,
}) => {
  if (loading) {
    return (
      <div className="w-full overflow-hidden rounded-lg border border-bg-border">
        <div className="flex items-center justify-center py-16">
          <svg className="animate-spin h-5 w-5 text-accent" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
          </svg>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto rounded-lg border border-bg-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-bg-border bg-bg-elevated">
            {columns.map(col => (
              <th
                key={col.key}
                className={`
                  px-4 py-3 text-xs font-medium text-text-secondary text-left
                  whitespace-nowrap select-none
                  ${col.className || ''}
                `}
              >
                {onSort && col.sortable ? (
                  <button
                    onClick={() => onSort(col.key)}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    {col.label}
                    <span className={sortKey === col.key ? 'text-accent' : 'opacity-30'}>
                      {sortKey === col.key && sortDir === 'desc' ? '▼' : '▲'}
                    </span>
                  </button>
                ) : col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-12 text-center text-text-secondary text-sm">
                {emptyMsg}
              </td>
            </tr>
          ) : (
            data.map((row, idx) => (
              <tr
                key={row[keyField] || idx}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`border-b border-bg-border last:border-0 hover:bg-bg-elevated/50 transition-colors ${onRowClick ? 'cursor-pointer' : ''}`}
              >
                {columns.map(col => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 text-text-primary ${col.cellClass || col.className || ''}`}
                  >
                    {col.render ? col.render(row[col.key], row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};