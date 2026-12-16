import { CircleCheck, CircleDashed, Info, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { StatusTone } from '../tokens';

const config: Record<StatusTone, { className: string; Icon: LucideIcon }> = {
  onTrack: { className: 'bg-status-on-track text-white', Icon: CircleCheck },
  atRisk: { className: 'bg-status-at-risk text-charcoal-900', Icon: TriangleAlert },
  delayed: { className: 'bg-status-delayed text-white', Icon: OctagonAlert },
  notStarted: { className: 'bg-status-not-started text-white', Icon: CircleDashed },
  info: { className: 'bg-status-info text-white', Icon: Info },
};

export interface StatusBadgeProps {
  tone: StatusTone;
  /** Already-translated label. Colour is never used alone: icon + word always. */
  label: string;
}

export function StatusBadge({ tone, label }: StatusBadgeProps) {
  const { className, Icon } = config[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-xs font-semibold ${className}`}>
      <Icon aria-hidden="true" size={14} strokeWidth={2.5} />
      {label}
    </span>
  );
}
