'use client';

import { AlertCircle, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import * as React from 'react';
import { api, setStoredToken } from '@/lib/api';
import type { AuthResponse } from '@/types/sst';

interface AuthViewProps {
  onAuthenticated: (data: AuthResponse) => void;
}

const inputClass =
  'h-10 w-full rounded-lg border border-[#cfe1e8] bg-white px-3 text-[13px] text-[#202f36] caret-[#344852] outline-none transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] placeholder:text-[#8aa3ad] focus:border-[#6798aa] focus:ring-2 focus:ring-[#85b2c1]/25 disabled:cursor-not-allowed disabled:opacity-60';

const labelClass = 'mb-1.5 block text-[12px] font-medium text-[#446574]';

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = React.useState<'login' | 'register'>('login');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [fullName, setFullName] = React.useState('');
  const [organizationName, setOrganizationName] = React.useState('');
  const [organizationNit, setOrganizationNit] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({
              email,
              password,
              fullName,
              organizationName: organizationName || undefined,
              organizationNit: organizationNit || undefined,
            });
      setStoredToken(data.accessToken);
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación');
    } finally {
      setLoading(false);
    }
  }

  function fillDemoCredentials() {
    setMode('login');
    setError(null);
    setEmail('consultor@sgsst.co');
    setPassword('SstAdmin2026*');
  }

  function switchMode(nextMode: 'login' | 'register') {
    setMode(nextMode);
    setError(null);
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#f4f8fa] px-4 text-[#202f36]">
      <main
        className="flex flex-1 items-center justify-center"
        style={{
          paddingTop: 'max(2rem, env(safe-area-inset-top, 0px))',
          paddingBottom: '2rem',
        }}
      >
        <div className="w-full max-w-[360px]">
          <div className="rounded-xl border border-[#cfe1e8] bg-white p-6 sm:p-7">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[#344852]">
                <ShieldCheck className="h-4 w-4 text-white" strokeWidth={1.8} />
              </div>
              <span className="text-[15px] font-semibold tracking-tight text-[#202f36]">
                Copiloto SG-SST
              </span>
            </div>

            <div key={mode} className="auth-swap">
              <h1 className="mt-6 text-[20px] font-semibold leading-tight tracking-[-0.02em] text-[#202f36]">
                {mode === 'login' ? 'Entrar al panel' : 'Crear cuenta'}
              </h1>

              <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-full-name" className={labelClass}>
                      Nombre completo
                    </label>
                    <input
                      id="auth-full-name"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nombre y apellido"
                      className={inputClass}
                    />
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-org-name" className={labelClass}>
                      Empresa inicial{' '}
                      <span className="font-normal text-[#527c8e]">
                        (opcional)
                      </span>
                    </label>
                    <input
                      id="auth-org-name"
                      autoComplete="organization"
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder="Nombre de la empresa"
                      className={inputClass}
                    />
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-org-nit" className={labelClass}>
                      NIT{' '}
                      <span className="font-normal text-[#527c8e]">
                        (opcional)
                      </span>
                    </label>
                    <input
                      id="auth-org-nit"
                      value={organizationNit}
                      onChange={(e) => setOrganizationNit(e.target.value)}
                      placeholder="900123456-7"
                      className={inputClass}
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className={labelClass}>
                    Correo electrónico
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nombre@empresa.com"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className={labelClass}>
                    Contraseña
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={
                        mode === 'login' ? 'current-password' : 'new-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`${inputClass} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="press-sm absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#527c8e] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40"
                      aria-label={
                        showPassword
                          ? 'Ocultar contraseña'
                          : 'Mostrar contraseña'
                      }
                    >
                      {showPassword ? (
                        <EyeOff key="off" className="icon-swap h-4 w-4" />
                      ) : (
                        <Eye key="on" className="icon-swap h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    key={error}
                    role="alert"
                    className="auth-shake flex items-start gap-2 rounded-lg border border-[#e7c9c0] bg-[#fbf2ef] px-3 py-2.5 text-[12px] leading-relaxed text-[#8a3b2c]"
                  >
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                      {error}
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  aria-busy={loading}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#344852] px-3 text-[13.5px] font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#202f36] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:pointer-events-none disabled:opacity-60 motion-reduce:transform-none"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {mode === 'login' ? 'Continuar' : 'Crear cuenta'}
                </button>
              </form>

              <p className="mt-4 text-center text-[12px] text-[#446574]">
                {mode === 'login'
                  ? '¿No tienes cuenta? '
                  : '¿Ya tienes cuenta? '}
                <button
                  type="button"
                  onClick={() =>
                    switchMode(mode === 'login' ? 'register' : 'login')
                  }
                  className="rounded-sm font-medium text-[#527c8e] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#344852] hover:underline hover:underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40"
                >
                  {mode === 'login' ? 'Crear cuenta' : 'Iniciar sesión'}
                </button>
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#e6eff3] pt-4 text-[12px]">
              <p
                className="min-w-0 truncate text-[#527c8e]"
                title="Demo: consultor@sgsst.co"
              >
                Demo: consultor@sgsst.co
              </p>
              <button
                type="button"
                onClick={fillDemoCredentials}
                className="shrink-0 rounded-sm font-medium text-[#527c8e] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#344852] hover:underline hover:underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40"
              >
                Usar
              </button>
            </div>
          </div>
        </div>
      </main>

      <footer
        className="pb-[max(1rem,env(safe-area-inset-bottom,0px))] pt-2 text-center text-[11px] leading-none text-[#527c8e]"
        style={{ opacity: 0.8 }}
      >
        Resolución 0312 · Decreto 1072
      </footer>
    </div>
  );
}
