import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

/** Briques d'interface communes. Zones tactiles d'au moins 48 px. */

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent font-semibold hover:brightness-105 active:brightness-95',
  secondary: 'border border-line bg-surface text-text hover:bg-surface-2',
  ghost: 'text-muted hover:text-text',
  danger: 'border border-line text-danger hover:bg-danger-soft',
};

export function Button({
  variant = 'secondary',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-[15px] transition',
        'disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function LinkButton({
  variant = 'secondary',
  className,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant }) {
  return (
    <a
      className={cx(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-[15px] no-underline transition',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </a>
  );
}

export function Card({
  children,
  className,
  tone = 'surface',
}: {
  children: ReactNode;
  className?: string;
  tone?: 'surface' | 'raised';
}) {
  return (
    <section
      className={cx(
        'flex flex-col gap-3 rounded-2xl p-4',
        tone === 'surface' ? 'border border-line bg-surface' : 'bg-surface-2',
        className,
      )}
    >
      {children}
    </section>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx('text-xs font-semibold tracking-[0.06em] text-muted uppercase', className)}>
      {children}
    </span>
  );
}

export function Chip({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'info' | 'accent' | 'ok' | 'danger' | 'warn';
}) {
  const tones = {
    neutral: 'bg-surface-2 text-soft',
    warn: 'bg-warn-soft text-warn font-semibold',
    info: 'bg-info-soft text-info-text font-semibold',
    accent: 'bg-accent-soft text-accent-text font-semibold',
    ok: 'bg-ok-soft text-ok font-semibold',
    danger: 'bg-danger-soft text-danger font-semibold',
  } as const;
  return <span className={cx('shrink-0 rounded-full px-2.5 py-1 text-xs whitespace-nowrap', tones[tone])}>{children}</span>;
}

export function Banner({
  tone,
  icon,
  children,
  action,
}: {
  tone: 'info' | 'accent' | 'danger' | 'warn';
  icon?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  const tones = {
    warn: 'bg-warn-soft text-warn',
    info: 'bg-info-soft text-info-text',
    accent: 'bg-accent-soft text-accent-text',
    danger: 'bg-danger-soft text-danger',
  } as const;
  return (
    <div role="status" className={cx('flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm leading-snug', tones[tone])}>
      {icon ? <span className="shrink-0">{icon}</span> : null}
      <span className="flex-1">{children}</span>
      {action}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-soft">
        {label}
      </label>
      {children}
      {hint ? <span className="text-xs leading-snug text-faint">{hint}</span> : null}
    </div>
  );
}

export const inputClass =
  'h-12 w-full rounded-xl border border-line bg-surface px-4 text-[15px] text-text placeholder:text-faint focus:border-accent focus:outline-none';

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex overflow-x-auto rounded-xl border border-line bg-surface p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-11 flex-1 rounded-lg px-1 text-sm whitespace-nowrap transition',
            value === o.value ? 'bg-accent font-semibold text-on-accent' : 'text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export { cx };
