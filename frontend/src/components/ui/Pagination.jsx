export const Pagination = ({ page, pageSize, total, onChange }) => {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="mt-3 flex items-center justify-between text-xs text-text-secondary">
      <span>{from}–{to} de {total}</span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(page - 1)} disabled={page <= 1}
          className="rounded border border-bg-border px-2.5 py-1 hover:bg-bg-elevated disabled:cursor-not-allowed disabled:opacity-40"
        >
          Anterior
        </button>
        <span>Página {page} de {pages}</span>
        <button
          onClick={() => onChange(page + 1)} disabled={page >= pages}
          className="rounded border border-bg-border px-2.5 py-1 hover:bg-bg-elevated disabled:cursor-not-allowed disabled:opacity-40"
        >
          Siguiente
        </button>
      </div>
    </div>
  );
};
