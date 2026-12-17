import type { StatusTone } from '../tokens';

/** Dot colour (the mark) and label colour (the text step, ≥ 4.5:1 in both themes). */
const config: Record<StatusTone, { dot: string; text: string; ring: string }> = {
  onTrack: { dot: 'bg-ok', text: 'text-ok-text', ring: 'border-ok/30 bg-ok/8' },
  atRisk: { dot: 'bg-warn', text: 'text-warn-text', ring: 'border-warn/35 bg-warn/10' },
  delayed: { dot: 'bg-danger', text: 'text-danger-text', ring: 'border-danger/35 bg-danger/10' },
  notStarted: { dot: 'bg-idle', text: 'text-idle-text', ring: 'border-line-strong bg-transparent' },
  info: { dot: 'bg-info', text: 'text-info-text', ring: 'border-info/30 bg-info/8' },
};

export interface StatusBadgeProps {
  tone: StatusTone;
  /** Already-translated label. Colour is never used alone: a dot and a word, always. */
  label: string;
}

export function StatusBadge({ tone, label }: StatusBadgeProps) {
  const { dot, text, ring } = config[tone];
  return (
    <span
      className={`label-mono inline-flex h-6 shrink-0 items-center gap-1.5 rounded-sm border px-2 whitespace-nowrap ${ring} ${text}`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
