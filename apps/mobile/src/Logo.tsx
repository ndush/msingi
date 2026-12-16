import { MARK, WORDMARK } from '@msingi/ui/logo-paths';
import Svg, { G, Path } from 'react-native-svg';
import { theme } from './theme';

/** Stacked logo on charcoal: white pillars, orange beam. */
export function StackedLogo({ height }: { height: number }) {
  return (
    <Svg viewBox="0 0 120 134" height={height} width={(height * 120) / 134} accessibilityLabel="MSINGI">
      <Path fill={theme.brand.white} d={MARK.leftPillar} />
      <Path fill={theme.brand.white} d={MARK.rightPillar} />
      <Path fill={theme.brand.orange} d={MARK.beam} />
      <G transform="translate(0 110) scale(1.165)">
        <Path fill={theme.brand.white} d={WORDMARK.d} />
      </G>
    </Svg>
  );
}
