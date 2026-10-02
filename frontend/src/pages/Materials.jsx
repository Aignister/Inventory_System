import { useEffect, useState } from 'react';
import { Plus, Search, Pencil, Trash2, Truck } from 'lucide-react';
import { Card, CardBody } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { Table } from '../components/ui/Table';
import { IconButton } from '../components/ui/IconButton';
import { getMaterials, getMaterial, deleteMaterial, getSuppliers } from '../api/materials';
import { hasRole } from '../lib/session';
import { MaterialFormModal } from '../components/modals/MaterialsFormModal';
import { SuppliersModal } from '../components/modals/SuppliersModal';

export default function Materials() {
  const [materials, setMaterials] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [showSuppliers, setShowSuppliers] = useState(false);
  const [formState, setFormState] = useState(null);

  const canManage = hasRole('ADMIN', 'MANAGER');
  const canDelete = hasRole('ADMIN');

  const loadSuppliers = async () => {
    try {
      const data = await getSuppliers();
      setSuppliers(data.suppliers);
    } catch (err) {
      setError(err.message);
    }
  };

  const loadMaterials = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getMaterials({ search: search || undefined });
      setMaterials(data.materials);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadSuppliers(); }, []);

  useEffect(() => {
    const t = setTimeout(loadMaterials, 350);
    return () => clearTimeout(t);
  }, [search]);

  const openEditMaterial = async (materialId) => {
    setError('');
    try {
      const data = await getMaterial(materialId);
      setFormState({ mode: 'edit', material: data.material });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (material) => {
    if (!window.confirm(`¿Desactivar "${material.name}"?`)) return;
    try {
      await deleteMaterial(material.material_id);
      loadMaterials();
    } catch (err) {
      setError(err.message);
    }
  };

  const columns = [
    { key: 'sku', label: 'SKU', className: 'font-mono' },
    { key: 'name', label: 'Nombre' },
    { key: 'unit_of_measure', label: 'Unidad' },
    {
      key: 'preferred_supplier', label: 'Proveedor',
      render: (value) => value || <span className="text-text-secondary">Sin proveedor</span>,
    },
    {
      key: 'unit_cost', label: 'Costo unitario',
      render: (value) => `$${Number(value).toFixed(2)}`,
    },
    { key: 'total_stock', label: 'Stock', render: (value) => Number(value || 0) },
    { key: 'stock_status', label: 'Estado', render: (value) => <Badge status={value || 'OK'} /> },
    {
      key: 'actions', label: '', className: 'w-20',
      render: (_, row) => (
        <div className="flex items-center gap-1">
          {canManage && (
            <IconButton onClick={() => openEditMaterial(row.material_id)} label="Editar">
              <Pencil className="h-4 w-4" />
            </IconButton>
          )}
          {canDelete && (
            <IconButton onClick={() => handleDelete(row)} label="Desactivar" danger>
              <Trash2 className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Materiales</h1>
          <p className="mt-1 text-sm text-text-secondary">Materias primas y proveedores</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowSuppliers(true)}>
            <Truck className="h-4 w-4" />
            Proveedores
          </Button>
          {canManage && (
            <Button onClick={() => setFormState({ mode: 'create' })}>
              <Plus className="h-4 w-4" />
              Nuevo material
            </Button>
          )}
        </div>
      </div>

      <Card className="mt-6">
        <CardBody>
          <Input
            placeholder="Buscar por nombre o SKU…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-4">
        <Table
          columns={columns}
          data={materials}
          loading={loading}
          keyField="material_id"
          emptyMsg="No se encontraron materiales"
        />
      </div>

      <SuppliersModal
        isOpen={showSuppliers}
        onClose={() => setShowSuppliers(false)}
        suppliers={suppliers}
        onChanged={loadSuppliers}
      />

      <MaterialFormModal
        state={formState}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); loadMaterials(); }}
      />
    </div>
  );
}