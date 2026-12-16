import { Button, Logo } from '@msingi/ui';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { api, ApiRequestError } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { useSession } from '../session';

/** Office roles must enrol TOTP before anything else works (the API enforces this). */
export function MfaEnrolPage() {
  const done = useSession((s) => s.mfaDone);
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <Logo variant="mark" className="h-12 self-start" />
      <TwoStepSetup onDone={done} />
    </main>
  );
}

/** Enrol an authenticator app: Spring gives a secret, the user proves it with one code (204 = on). */
export function TwoStepSetup({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const setup = useQuery({ queryKey: ['totp-setup'], staleTime: Infinity, queryFn: () => api<{ secret: string; otpauthUri?: string }>('/auth/mfa/setup', { method: 'POST', body: '{}' }) });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [on, setOn] = useState(false);

  const confirm = async () => {
    try {
      await api('/auth/mfa/confirm', { method: 'POST', body: JSON.stringify({ totp: code }) });
      setOn(true);
      onDone?.();
    } catch (err) {
      setError(t(err instanceof ApiRequestError && err.code === 'mfa_invalid' ? 'error.mfa_invalid' : 'error.internal_error'));
    }
  };

  if (on) return <p role="status">Two-step sign-in is on. You will be asked for a code from your app each time you sign in.</p>;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl">Set up two-step sign-in</h1>
      <p className="text-fg-muted">
        Add MSINGI to an authenticator app (Google Authenticator, Microsoft Authenticator) using this key, then enter the 6-digit code.
      </p>
      {/* ponytail: key shown as text, plus the otpauth link for a phone; add a QR code when office users ask for it. */}
      <code className="rounded-md bg-surface-sunken p-3 text-center text-lg tracking-widest break-all">{setup.data?.secret ?? '…'}</code>
      {setup.data?.otpauthUri && <a className="text-sm underline" href={setup.data.otpauthUri}>On this phone? Open in your authenticator app</a>}
      {setup.error && <p role="alert" className="text-sm">{t('error.internal_error')}</p>}
      <label htmlFor="totp" className="text-sm font-semibold">{t('auth.totp')}</label>
      <input id="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} className="min-h-11 rounded-md border border-line bg-surface px-3 tabular" />
      {error && <p role="alert" className="text-sm">{error}</p>}
      <Button onClick={confirm} disabled={code.length !== 6 || !setup.data} icon={<ShieldCheck size={18} />}>Confirm</Button>
    </div>
  );
}
