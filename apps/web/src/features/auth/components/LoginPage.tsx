import { zodResolver } from '@hookform/resolvers/zod';
import {
  officeLoginSchema,
  springOfficeLoginSchema,
  type MessageKey,
  type OfficeLoginInput,
} from '@msingi/shared';
import { Button, Logo } from '@msingi/ui';
import { BadgeCheck, CircleAlert, ClipboardList, LogIn, Wallet, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { acceptTokens, ApiRequestError, login } from '../../../lib/api';
import { useLocale, useT } from '../../../lib/i18n';
import { SiteBackdrop } from '../../shell/components/SiteBackdrop';
import { useSession } from '../session';

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger-text dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

const inputClass =
  'min-h-11 rounded-md border border-line bg-surface px-3 text-base tabular focus-visible:border-orange-500';

function useLogin() {
  const t = useT();
  const acceptToken = useSession((s) => s.acceptToken);
  const [formError, setFormError] = useState<string | null>(null);
  const [needTotp, setNeedTotp] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const submit = async (body: object) => {
    setFormError(null);
    setAttempt((n) => n + 1);
    try {
      const res = await login(body);
      acceptTokens(res);
      acceptToken(res.accessToken);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'mfa_required') setNeedTotp(true);
      setFormError(t(`error.${err instanceof ApiRequestError ? err.code : 'internal_error'}` as MessageKey));
    }
  };
  return { submit, formError, needTotp, attempt };
}

/** Styled as an error, and re-mounted on every attempt so a repeat failure is seen and announced again. */
function FormError({ text, attempt }: { text: string | null; attempt: number }) {
  if (!text) return null;
  return (
    <p
      key={attempt}
      role="alert"
      className="flex items-start gap-2 rounded-md border border-danger/50 bg-danger/10 p-3 text-sm font-medium animate-settle"
    >
      <CircleAlert size={18} className="mt-px shrink-0 text-status-delayed" aria-hidden="true" />
      {text}
    </p>
  );
}

/** One sign-in for everyone: email or phone, with a password or PIN. The server knows which role it is. */
function LoginForm() {
  const t = useT();
  const { submit, formError, needTotp, attempt } = useLogin();
  const form = useForm<z.input<typeof officeLoginSchema>, unknown, OfficeLoginInput>({
    resolver: zodResolver(springOfficeLoginSchema),
  });
  const err = form.formState.errors;
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={form.handleSubmit(submit)}>
      <Field id="email" label={t('auth.emailOrPhone')} error={err.email?.message}>
        <input
          id="email"
          type="text"
          autoComplete="username"
          placeholder={t('auth.loginHint')}
          className={inputClass}
          aria-invalid={!!err.email}
          {...form.register('email')}
        />
      </Field>
      <Field id="password" label={t('auth.passwordOrPin')} error={err.password?.message}>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          className={inputClass}
          aria-invalid={!!err.password}
          {...form.register('password')}
        />
      </Field>
      {needTotp && (
        <Field id="totp" label={t('auth.totp')} error={err.totp?.message}>
          <input
            id="totp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- moving focus to the newly revealed step is the expected flow
            autoFocus
            className={inputClass}
            {...form.register('totp')}
          />
        </Field>
      )}
      <FormError text={formError} attempt={attempt} />
      <Button type="submit" loading={form.formState.isSubmitting} icon={<LogIn size={18} />}>
        {t('auth.signIn')}
      </Button>
    </form>
  );
}

const FEATURES: [LucideIcon, MessageKey, MessageKey][] = [
  [ClipboardList, 'app.f1', 'app.f1d'],
  [BadgeCheck, 'app.f2', 'app.f2d'],
  [Wallet, 'app.f3', 'app.f3d'],
];

export function LoginPage() {
  const t = useT();
  const { locale, setLocale } = useLocale();
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section
        aria-hidden="true"
        className="login-sky relative hidden flex-col items-center justify-center overflow-hidden bg-charcoal-900 px-8 pb-36 lg:flex"
      >
        <div className="beam-hatch absolute inset-0 opacity-50" />
        {/* Dusk over a site: the logo lit from behind, the skyline and the working crane along the bottom. */}
        <div className="absolute top-1/2 left-1/2 size-[34rem] -translate-x-1/2 -translate-y-[60%] rounded-full bg-orange-500/20 blur-3xl" />
        <Logo
          variant="stacked"
          tone="onDark"
          className="relative z-10 mb-6 h-32 drop-shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
        />
        <div className="relative z-10 mb-6 max-w-sm text-center">
          <p className="font-heading text-3xl font-bold text-white">{t('app.pitch')}</p>
          <p className="mt-2 text-sm leading-relaxed text-charcoal-300">{t('app.pitchBody')}</p>
        </div>
        <ul className="relative z-10 flex w-full max-w-sm flex-col gap-2.5">
          {FEATURES.map(([Icon, title, detail]) => (
            <li
              key={title}
              className="flex items-center gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-sm"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-white">{t(title)}</span>
                <span className="text-xs text-charcoal-300">{t(detail)}</span>
              </span>
            </li>
          ))}
        </ul>
        <SiteBackdrop className="pointer-events-none absolute inset-x-0 bottom-0 w-full text-charcoal-300 opacity-35" />
      </section>
      <section className="site-canvas relative flex flex-col items-center justify-center gap-6 overflow-hidden p-6 pb-28 lg:pb-6">
        {/* Phones and tablets: the same dusk-over-a-site scene as the desktop panel, behind the form. */}
        <div aria-hidden="true" className="login-sky absolute inset-0 bg-charcoal-900 lg:hidden">
          <div className="beam-hatch absolute inset-0 opacity-50" />
          <div className="absolute top-0 left-1/2 size-[26rem] -translate-x-1/2 -translate-y-1/3 rounded-full bg-orange-500/20 blur-3xl" />
          <SiteBackdrop className="pointer-events-none absolute inset-x-0 bottom-0 w-full text-charcoal-300 opacity-35" />
        </div>
        <div className="relative z-10 flex flex-col items-center text-center lg:hidden">
          <Logo variant="stacked" tone="onDark" className="h-20 drop-shadow-[0_12px_32px_rgba(0,0,0,0.45)]" />
          <p className="mt-4 font-heading text-2xl font-bold text-white">{t('app.pitch')}</p>
        </div>
        <div className="page-enter relative z-10 w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-[var(--shadow-3)] sm:p-8">
          <p className="label-mono mb-2 flex items-center gap-2 text-fg-muted">
            <span aria-hidden="true" className="h-3 w-[3px] -skew-x-[32deg] bg-signal" />
            MSINGI office
          </p>
          <h1 className="mb-6 text-3xl">{t('auth.signIn')}</h1>
          <LoginForm />
          <div className="mt-8 flex items-center gap-2 text-sm">
            <label htmlFor="locale">{t('auth.language')}</label>
            <select
              id="locale"
              value={locale}
              onChange={(e) => setLocale(e.target.value as 'en' | 'sw')}
              className="rounded-md border border-line-strong bg-surface py-1.5 pr-8 pl-2.5"
            >
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </select>
          </div>
        </div>
      </section>
    </main>
  );
}
