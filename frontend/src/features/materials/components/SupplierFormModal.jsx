import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { createSupplier, updateSupplier } from '../api/materials';

const EMPTY_FORM = {
  code: '', name: '', contact_name: '', email: '', phone: '',
  address: '', city: '', state: '', country_code: 'MX',
};

export function SupplierFormModal({ state, onClose, onSaved }) {
  const isEdit = state?.mode === 'edit';
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setError('');
    if (state.mode === 'edit') {
      const s = state.supplier;
      setForm({
        code: s.code, name: s.name, contact_name: s.contact_name ?? '', email: s.email ?? '', phone: s.phone ?? '',
        address: s.address ?? '', city: s.city ?? '', state: s.state ?? '', country_code: s.country_code || 'MX',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [state]);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name || (!isEdit && !form.code)) {
      setError('Código y nombre son requeridos');
      return;
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError('El correo electrónico no es válido');
      return;
    }
    if (form.country_code.length !== 2) {
      setError('El país debe ser un código de 2 letras (ej. MX)');
      return;
    }

    setSaving(true);
    try {
      if (isEdit) {
        const { code: _code, ...rest } = form;
        await updateSupplier(state.supplier.supplier_id, rest);
      } else {
        await createSupplier(form);
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={!!state}
      onClose={onClose}
      title={isEdit ? `Editar proveedor — ${state.supplier.code}` : 'Nuevo proveedor'}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
        <Input label="Código" required value={form.code} onChange={handleChange('code')} placeholder="PROV-XXX" disabled={isEdit} />
        <Input label="Nombre" required value={form.name} onChange={handleChange('name')} />
        <Input label="Contacto" value={form.contact_name} onChange={handleChange('contact_name')} />
        <Input label="Correo electrónico" type="email" value={form.email} onChange={handleChange('email')} />
        <Input label="Teléfono" value={form.phone} onChange={handleChange('phone')} />
        <Input label="País (código)" maxLength={2} value={form.country_code} onChange={handleChange('country_code')} />
        <div className="col-span-2">
          <Input label="Dirección" value={form.address} onChange={handleChange('address')} />
        </div>
        <Input label="Ciudad" value={form.city} onChange={handleChange('city')} />
        <Input label="Estado" value={form.state} onChange={handleChange('state')} />

        {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}

        <div className="col-span-2 mt-2">
          <Button type="submit" loading={saving} className="w-full">
            {isEdit ? 'Guardar cambios' : 'Crear proveedor'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
