import { brand } from '../tokens';
import { MARK, WORDMARK } from '../logo-paths';

export interface LogoProps {
  variant?: 'mark' | 'stacked' | 'wordmark';
  /** `onLight` uses charcoal pillars; `onDark` uses white pillars. The beam is always orange. */
  tone?: 'onLight' | 'onDark';
  className?: string;
  title?: string;
}

export function Logo({ variant = 'stacked', tone = 'onLight', className, title = 'MSINGI' }: LogoProps) {
  const ink = tone === 'onLight' ? brand.charcoal : brand.white;
  const mark = (
    <>
      <path fill={ink} d={MARK.leftPillar} />
      <path fill={ink} d={MARK.rightPillar} />
      <path fill={brand.orange} d={MARK.beam} />
    </>
  );
  const viewBox = variant === 'mark' ? MARK.viewBox : variant === 'wordmark' ? WORDMARK.viewBox : '0 0 120 134';
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} role="img" aria-label={title} className={className}>
      {variant !== 'wordmark' && mark}
      {variant === 'wordmark' && <path fill={ink} d={WORDMARK.d} />}
      {variant === 'stacked' && (
        <g transform="translate(0 110) scale(1.165)">
          <path fill={ink} d={WORDMARK.d} />
        </g>
      )}
    </svg>
  );
}
