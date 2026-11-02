import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';

export function TempPasswordModal({ state, onClose }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { setCopied(false); }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(state.password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal isOpen={!!state} onClose={onClose} title={state?.reset ? 'Contraseña restablecida' : 'Usuario creado'} size="md">
      {state && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-primary">
            Entrega estos datos a <b>{state.name}</b>. Deberá cambiar la contraseña al entrar por primera vez.
          </p>
          <div className="rounded border border-bg-border bg-bg-elevated p-4">
            <p className="text-xs text-text-secondary">Correo</p>
            <p className="text-sm text-text-primary">{state.email}</p>
            <p className="mt-3 text-xs text-text-secondary">Contraseña temporal</p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <code className="select-all font-mono text-lg tracking-wider text-text-primary" data-testid="temp-password">{state.password}</code>
              <Button variant="secondary" size="sm" onClick={copy}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copiada' : 'Copiar'}
              </Button>
            </div>
          </div>
          <p className="rounded border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-text-primary">
            Esta contraseña <b>no se volverá a mostrar</b> ni queda guardada en texto. Si se pierde, restablécela desde la lista de usuarios.
          </p>
          <Button onClick={onClose}>Listo, ya la copié</Button>
        </div>
      )}
    </Modal>
  );
}
