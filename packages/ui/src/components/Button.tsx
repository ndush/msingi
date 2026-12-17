import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'field';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** `field` is the 56 px gloved-hand target used in the site app; `sm` is for dense toolbars. */
  size?: Size;
  /** Every action shows an icon and a word. */
  icon?: ReactNode;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  // One primary action per screen. Orange means "do this", nothing else.
  primary:
    'bg-action text-on-action hover:bg-action-hover shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.2)]',
  secondary: 'bg-surface text-fg border border-line-strong hover:bg-hover hover:border-fg-faint',
  ghost: 'text-fg-secondary hover:bg-hover hover:text-fg',
  danger: 'bg-transparent text-danger-text border border-danger/50 hover:bg-danger/10',
};
const sizes: Record<Size, string> = {
  sm: 'min-h-8 px-3 text-[13px] gap-1.5',
  md: 'min-h-10 px-4 text-sm gap-2',
  field: 'min-h-14 px-6 text-lg gap-3 w-full',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    icon,
    loading = false,
    disabled,
    className = '',
    children,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center rounded-md font-semibold whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-45 ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
        />
      ) : (
        icon && (
          <span aria-hidden="true" className="-ml-0.5 shrink-0">
            {icon}
          </span>
        )
      )}
      {children !== undefined && children !== null && children !== false && (
        <span className="contents">{children}</span>
      )}
    </button>
  );
});
