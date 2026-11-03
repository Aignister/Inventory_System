import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { ProductionModal } from '../../movements/components/ProductionModal';
import { acceptRecommendation } from '../api/alerts';
import { money, qty } from '../../../lib/format';

const Row = ({ label, children }) => (
  <div className="flex justify-between gap-4 border-b border-bg-border py-1.5 text-sm last:border-b-0">
    <span className="text-text-secondary">{label}</span>
    <span className="text-right text-text-primary">{children}</span>
  </div>
);

function Summary({ rec }) {
  const a = rec.action || {};
  const item = rec.product_id ? `${rec.product_sku} — ${rec.product_name}` : `${rec.material_sku} — ${rec.material_name}`;
  switch (rec.rec_type) {
    case 'PURCHASE':
      return (
        <>
          <p className="text-sm text-text-primary">Se creará una <strong>orden de compra en borrador</strong>:</p>
          <div className="rounded border border-bg-border px-3 py-1">
            <Row label="Material">{item}</Row>
            <Row label="Cantidad">{qty(a.quantity)} {a.unit}</Row>
            <Row label="Proveedor">{a.supplier_name || '—'}</Row>
            {a.estimated_cost != null && <Row label="Costo estimado">{money(a.estimated_cost)} + IVA</Row>}
          </div>
          <p className="text-xs text-text-secondary">Desde Compras podrás revisarla, elegir el almacén destino y enviarla al proveedor.</p>
        </>
      );
    case 'ADJUST_REORDER_POINT':
      return (
        <>
          <p className="text-sm text-text-primary">Se actualizará el <strong>punto de reorden</strong> de {item}:</p>
          <div className="rounded border border-bg-border px-3 py-1">
            <Row label="Actual">{qty(a.current_reorder_point)}</Row>
            <Row label="Nuevo">{qty(a.new_reorder_point)}</Row>
          </div>
          <p className="text-xs text-text-secondary">El cambio queda en el historial del {rec.product_id ? 'producto' : 'material'}.</p>
        </>
      );
    case 'PRODUCTION':
      return (
        <>
          <p className="text-sm text-text-primary">Producir <strong>{qty(a.quantity)} {a.unit}</strong> de {item}.</p>
          {a.material_shortages?.length > 0 && (
            <div className="rounded border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-text-primary">
              <p className="flex items-center gap-1.5 font-medium text-warning"><AlertTriangle className="h-3.5 w-3.5" /> No alcanza el material:</p>
              <ul className="mt-1 list-disc pl-5">
                {a.material_shortages.map((s) => (
                  <li key={s.sku}>{s.nombre}: se necesitan {qty(s.necesario)} {s.unidad}, hay {qty(s.disponible)}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-text-secondary">
            Registrar la producción descuenta los materiales de la receta. Si todavía no se fabrica, acepta sin registrar y
            regístrala desde Movimientos cuando ocurra.
          </p>
        </>
      );
    case 'REDUCE_STOCK':
      return (
        <>
          <p className="text-sm text-text-primary">
            Se registrará la decisión de <strong>pausar la {a.pause === 'PRODUCTION' ? 'producción' : 'compra'}</strong> de {item}
            {a.excess_quantity ? ` (excedente ≈ ${qty(a.excess_quantity)} ${a.unit})` : ''}.
          </p>
          <p className="text-xs text-text-secondary">No modifica el inventario ni las órdenes existentes.</p>
        </>
      );
    default:
      return null;
  }
}

const CONFIRM_LABEL = {
  PURCHASE: 'Crear orden de compra',
  ADJUST_REORDER_POINT: 'Actualizar punto de reorden',
  PRODUCTION: 'Aceptar sin registrar',
  REDUCE_STOCK: 'Aceptar',
};

export function AcceptRecommendationModal({ rec, onClose, onAccepted }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [producing, setProducing] = useState(false);

  useEffect(() => { setError(''); setProducing(false); }, [rec]);

  if (!rec) return null;

  const accept = async (body = {}) => {
    const res = await acceptRecommendation(rec.rec_id, body);
    onAccepted(res.recommendation);
  };

  const handleConfirm = async () => {
    setSaving(true);
    setError('');
    try {
      await accept();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (producing) {
    return (
      <ProductionModal
        isOpen onClose={() => setProducing(false)} onSaved={() => {}}
        initialProductId={rec.product_id} initialQuantity={rec.action?.quantity} lockProduct
        submit={(payload) => accept({ production: payload })}
      />
    );
  }

  return (
    <Modal isOpen onClose={onClose} title="Aceptar recomendación" size="md">
      <div className="flex flex-col gap-3">
        <p className="text-xs font-medium text-text-secondary">{rec.title}</p>
        <Summary rec={rec} />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <div className="mt-1 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button variant={rec.rec_type === 'PRODUCTION' ? 'secondary' : 'primary'} onClick={handleConfirm} loading={saving}>
            {CONFIRM_LABEL[rec.rec_type] || 'Aceptar'}
          </Button>
          {rec.rec_type === 'PRODUCTION' && (
            <Button onClick={() => setProducing(true)} disabled={saving}>Registrar producción ahora</Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
