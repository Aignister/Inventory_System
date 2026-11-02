import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBasket } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { getSuggestions } from '../api/purchasing';
import { hasRole } from '../../../lib/session';
import { money, qty } from '../../../lib/format';

export function SuggestionsTab({ refreshKey, onCreate }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState({});
  const [quantities, setQuantities] = useState({});
  const canCreate = hasRole('ADMIN', 'MANAGER');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getSuggestions()
      .then((d) => { if (!cancelled) { setRows(d.suggestions); setError(''); } })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [refreshKey]);

  const groups = useMemo(() => {
    const map = new Map();
    for (const r of rows) {
      const key = r.supplier_id || 'none';
      if (!map.has(key)) map.set(key, { supplier_id: r.supplier_id, supplier_name: r.supplier_name, items: [] });
      map.get(key).items.push(r);
    }
    return [...map.values()].sort((a, b) => (a.supplier_id ? 0 : 1) - (b.supplier_id ? 0 : 1));
  }, [rows]);

  const coverDays = (r) => {
    const q = parseFloat(quantityOf(r)) || 0;
    return r.avg_daily_demand > 0 ? (r.position + q) / r.avg_daily_demand : null;
  };
  const quantityOf = (r) => (quantities[r.material_id] !== undefined ? quantities[r.material_id] : String(r.suggested_quantity));

  if (loading) return <p className="text-sm text-text-secondary">Calculando sugerencias…</p>;
  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (rows.length === 0) {
    return (
      <Card><CardBody>
        <p className="text-sm text-text-primary">No hay materiales por reponer.</p>
        <p className="mt-1 text-xs text-text-secondary">Todos los materiales con punto de reorden tienen suficiente disponible o ya vienen en camino.</p>
      </CardBody></Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-text-secondary">
        Materiales cuya posición (disponible + lo que ya viene en camino) está en o por debajo de su punto de reorden y,
        según el pronóstico de demanda, los que aún no llegan a él pero tienen 30 % o más de probabilidad de agotarse antes de que llegue un pedido.
        La cantidad sugerida son múltiplos de la cantidad de reorden hasta quedar por encima del punto de reorden (o del que sugiere el pronóstico, si es mayor); puedes ajustarla.
        El proveedor sugerido es el preferido del material (o el de menor costo).
      </p>

      {groups.map((g) => {
        const selected = g.items.filter((r) => picked[r.material_id] !== false && parseFloat(quantityOf(r)) > 0);
        const estimated = selected.reduce((s, r) => s + (parseFloat(quantityOf(r)) || 0) * r.unit_cost, 0);
        return (
          <Card key={g.supplier_id || 'none'}>
            <CardBody>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-text-primary">{g.supplier_id ? g.supplier_name : 'Sin proveedor asignado'}</p>
                  <p className="text-xs text-text-secondary">
                    {g.supplier_id
                      ? `${g.items.length} material(es) por reponer`
                      : 'Vincula un proveedor a estos materiales en Materiales para poder comprarlos desde aquí'}
                  </p>
                </div>
                {g.supplier_id && canCreate && (
                  <Button
                    disabled={selected.length === 0}
                    onClick={() => onCreate({
                      supplier_id: g.supplier_id, origin: 'REORDER_ALERT',
                      lines: selected.map((r) => ({ material_id: r.material_id, quantity_ordered: parseFloat(quantityOf(r)), unit_cost: r.unit_cost })),
                    })}
                  >
                    <ShoppingBasket className="h-4 w-4" /> Crear orden ({money(estimated)} + IVA)
                  </Button>
                )}
              </div>

              <div className="mt-3 overflow-x-auto rounded border border-bg-border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-bg-border bg-bg-elevated text-xs text-text-secondary">
                      {g.supplier_id && canCreate && <th className="w-10 px-3 py-2" />}
                      <th className="px-3 py-2 text-left font-medium">Material</th>
                      <th className="px-3 py-2 text-left font-medium">Motivo</th>
                      <th className="px-3 py-2 text-right font-medium">Disponible</th>
                      <th className="px-3 py-2 text-right font-medium">En camino</th>
                      <th className="px-3 py-2 text-right font-medium">Reorden</th>
                      <th className="px-3 py-2 text-right font-medium">Entrega</th>
                      <th className="px-3 py-2 text-right font-medium">Costo unit.</th>
                      <th className="w-32 px-3 py-2 text-left font-medium">Cantidad</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((r) => (
                      <tr key={r.material_id} className="border-b border-bg-border last:border-0">
                        {g.supplier_id && canCreate && (
                          <td className="px-3 py-2">
                            <input
                              type="checkbox" checked={picked[r.material_id] !== false}
                              onChange={(e) => setPicked((s) => ({ ...s, [r.material_id]: e.target.checked }))}
                              aria-label={`Incluir ${r.sku}`}
                            />
                          </td>
                        )}
                        <td className="px-3 py-2">
                          <Link to={`/materials/${r.material_id}`} className="text-accent hover:underline">
                            <span className="block font-mono text-xs text-text-secondary">{r.sku}</span>{r.name}
                          </Link>
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={r.reason === 'FORECAST' ? 'info' : 'warning'}
                            label={r.reason === 'FORECAST' ? 'Pronóstico' : 'Punto de reorden'}
                          />
                          {r.stockout_risk != null && (
                            <span className="block text-xs text-text-secondary" title="Probabilidad de agotarse antes de que llegue un pedido nuevo">
                              riesgo {Math.round(r.stockout_risk * 100)} %
                              {r.forecast_30d != null && ` · 30 d: ${qty(Math.round(r.forecast_30d))}`}
                            </span>
                          )}
                        </td>
                        <td className={`px-3 py-2 text-right ${r.available <= 0 ? 'text-danger' : 'text-text-primary'}`}>{qty(r.available)} {r.unit_of_measure}</td>
                        <td className="px-3 py-2 text-right text-text-secondary">
                          {r.on_order > 0 ? `${qty(r.on_order)}` : '—'}
                          {r.in_draft > 0 && <span className="block text-xs text-warning">{qty(r.in_draft)} en borrador</span>}
                        </td>
                        <td className="px-3 py-2 text-right text-text-secondary">{qty(r.reorder_point)}</td>
                        <td className="px-3 py-2 text-right text-text-secondary">{r.lead_time_days ? `${r.lead_time_days} d` : '—'}</td>
                        <td className="px-3 py-2 text-right text-text-secondary">{money(r.unit_cost)}</td>
                        <td className="px-3 py-2">
                          {g.supplier_id && canCreate ? (
                            <input
                              type="number" step="0.0001" min="0"
                              value={quantityOf(r)} onChange={(e) => setQuantities((s) => ({ ...s, [r.material_id]: e.target.value }))}
                              className="w-full rounded border border-bg-border bg-bg-elevated px-2 py-1 text-sm text-text-primary focus:border-accent focus:outline-none"
                              aria-label={`Cantidad a comprar de ${r.sku}`}
                            />
                          ) : qty(r.suggested_quantity)}
                          {coverDays(r) != null && (
                            <span className="mt-0.5 block text-xs text-text-secondary">cubre ≈ {Math.round(coverDays(r))} días</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}
