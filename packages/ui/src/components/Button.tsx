import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'md' | 'field';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** `field` is the 56 px gloved-hand target used in the site app. */
  size?: Size;
  /** Every action shows an icon and a word. */
  icon?: ReactNode;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  // One primary action per screen.
  primary: 'bg-action text-on-action hover:bg-action-hover',
  secondary: 'bg-surface-raised text-fg border border-line hover:bg-surface-sunken',
  ghost: 'text-fg hover:bg-surface-sunken',
  danger: 'bg-status-delayed text-white hover:brightness-110',
};
const sizes: Record<Size, string> = {
  md: 'min-h-10 px-4 text-sm gap-2',
  field: 'min-h-14 px-6 text-lg gap-3 w-full',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon, loading = false, disabled, className = '', children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center rounded-md font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {icon && <span aria-hidden="true" className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
});
