import { useRef } from 'react';
import { Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '@/components/ui/AppIcon';
import { useTheme } from '@/theme/useTheme';

export function LifeAdjustButton({
  name,
  life,
  delta,
  large,
  disabled,
  onAdjust,
}: {
  name: string;
  life: number;
  delta: -1 | 1;
  large: boolean;
  disabled: boolean;
  onAdjust: (delta: number) => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const held = useRef(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${delta < 0 ? t('tracker.decreaseLife') : t('tracker.increaseLife')}`}
      accessibilityValue={{ text: `${life} · ${t('tracker.life')}` }}
      accessibilityHint={t('tracker.holdForTen')}
      accessibilityState={{ disabled }}
      disabled={disabled}
      delayLongPress={420}
      onPressIn={() => { held.current = false; }}
      onLongPress={() => { held.current = true; onAdjust(delta * 10); }}
      onPress={() => { if (!held.current) onAdjust(delta); }}
      style={({ pressed }) => [
        { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
        { backgroundColor: pressed ? theme.colors.atlas : theme.colors.surface },
        disabled && { opacity: 0.38 },
      ]}
    >
      <AppIcon name={delta < 0 ? 'subtract' : 'add'} size={large ? 32 : 26} color={theme.colors.text} />
    </Pressable>
  );
}
