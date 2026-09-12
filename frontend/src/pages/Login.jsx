import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react';
import { Input } from '../components/ui/Input';
import Button from '../components/ui/Button';
import { Card, CardBody } from '../components/ui/Card';
import { apiFetch } from '../api/client';

export default function Login() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.email || !form.password) {
      setError('Ingresa tu correo y contraseña');
      return;
    }

    setLoading(true);
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 relative overflow-hidden">
      {/* Único acento visual: resplandor sutil, estático, sin animación dispersa */}
      <div
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-150 w-150 rounded-full bg-accent/10 blur-[120px]"
        aria-hidden="true"
      />

      <Card className="relative w-full max-w-100">
        <CardBody>
          <div className="px-3 py-6">
            <div className="text-center mb-8">
              <h1 className="text-2xl font-semibold text-text-primary">Iniciar sesión</h1>
              <p className="mt-1.5 text-sm text-text-secondary">
                Accede al sistema de inventarios
              </p>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <Input
                label="Correo electrónico"
                type="email"
                placeholder="admin@inventory.com"
                value={form.email}
                onChange={handleChange('email')}
                leftIcon={<Mail className="h-4 w-4" />}
                required
                autoComplete="email"
              />

              <Input
                label="Contraseña"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={form.password}
                onChange={handleChange('password')}
                leftIcon={<Lock className="h-4 w-4" />}
                rightIcon={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-text-secondary hover:text-text-primary transition-colors"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
                required
                autoComplete="current-password"
              />

              {error && (
                <p role="alert" className="text-xs text-danger -mt-1">
                  {error}
                </p>
              )}

              <Button type="submit" loading={loading} className="w-full mt-2">
                Iniciar sesión
              </Button>
            </form>

            <p className="mt-6 text-center text-xs text-text-secondary">
              ¿Problemas para acceder?{' '}
              <span className="text-text-primary">Contacta a tu administrador</span>
            </p>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}