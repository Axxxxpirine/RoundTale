import Svg, { Circle, Line, Path } from 'react-native-svg';

interface BrandMarkProps {
  size?: number;
  color: string;
  accent?: string;
}

export function BrandMark({ size = 32, color, accent = color }: BrandMarkProps) {
  return (
    <Svg accessibilityRole="image" accessibilityLabel="RoundTale" width={size} height={size} viewBox="0 0 40 40">
      <Circle cx="20" cy="20" r="16" fill="none" stroke={color} strokeWidth="1.5" />
      <Circle cx="20" cy="20" r="3" fill={accent} />
      <Path d="M20 5 L23 17 L20 14 L17 17 Z" fill={color} />
      <Path d="M20 35 L17 23 L20 26 L23 23 Z" fill={color} opacity={0.68} />
      <Line x1="7" y1="20" x2="33" y2="20" stroke={color} strokeWidth="1" opacity={0.52} />
      <Line x1="20" y1="7" x2="20" y2="33" stroke={color} strokeWidth="1" opacity={0.52} />
      <Circle cx="20" cy="5" r="1.5" fill={accent} />
    </Svg>
  );
}
