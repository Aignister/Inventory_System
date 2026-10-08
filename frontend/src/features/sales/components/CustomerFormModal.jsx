import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { createCustomer, updateCustomer } from '../api/sales';
import { SEGMENT_OPTIONS } from '../constants';

const EMPTY_FORM = { code: '', name: '', email: '', phone: '', segment: 'GENERAL', city: '', state: '', country_code: 'MX' };

export function CustomerFormModal({ state, onClose, onSaved }) {
  const isEdit = state?.mode === 'edit';
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setError('');
    if (state.mode === 'edit') {
      const c = state.customer;
      setForm({
        code: c.code, name: c.name, email: c.email ?? '', phone: c.phone ?? '', segment: c.segment || 'GENERAL',
        city: c.city ?? '', state: c.state ?? '', country_code: c.country_code || 'MX',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [state]);

  const handleChange = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name || (!isEdit && !form.code)) { setError('Código y nombre son requeridos'); return; }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setError('El correo electrónico no es válido'); return; }
    if (form.country_code.length !== 2) { setError('El país debe ser un código de 2 letras (ej. MX)'); return; }

    setSaving(true);
    try {
      if (isEdit) {
        const { code: _code, ...rest } = form;
        await updateCustomer(state.customer.customer_id, rest);
      } else {
        await createCustomer(form);
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={!!state} onClose={onClose} title={isEdit ? `Editar cliente — ${state.customer.code}` : 'Nuevo cliente'} size="lg">
      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
        <Input label="Código" required value={form.code} onChange={handleChange('code')} placeholder="CLI-XXX" disabled={isEdit} />
        <Input label="Nombre" required value={form.name} onChange={handleChange('name')} />
        <Input label="Correo electrónico" type="email" value={form.email} onChange={handleChange('email')} />
        <Input label="Teléfono" value={form.phone} onChange={handleChange('phone')} />
        <Select label="Segmento" value={form.segment} onChange={handleChange('segment')} options={SEGMENT_OPTIONS} />
        <Input label="País (código)" maxLength={2} value={form.country_code} onChange={handleChange('country_code')} />
        <Input label="Ciudad" value={form.city} onChange={handleChange('city')} />
        <Input label="Estado" value={form.state} onChange={handleChange('state')} />

        {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}

        <div className="col-span-2 mt-2">
          <Button type="submit" loading={saving} className="w-full">{isEdit ? 'Guardar cambios' : 'Crear cliente'}</Button>
        </div>
      </form>
    </Modal>
  );
}
