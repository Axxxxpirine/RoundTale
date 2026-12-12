import { ActivityIndicator, Pressable, StyleSheet, Text, View, type PressableProps } from 'react-native';

import { AppIcon, type AppIconName } from './AppIcon';
import { useTheme } from '@/theme/useTheme';

interface PrimaryButtonProps extends PressableProps {
  label: string;
  icon?: AppIconName;
  loading?: boolean;
  tone?: 'primary' | 'secondary' | 'danger';
  /** Side-by-side buttons: the icon sits inline so short labels never break mid-word. */
  compact?: boolean;
}

export function PrimaryButton({ label, icon, loading = false, tone = 'primary', compact = false, disabled, style, ...props }: PrimaryButtonProps) {
  const theme = useTheme();
  const background = tone === 'primary' ? theme.colors.coral : tone === 'danger' ? theme.colors.error : theme.colors.surface;
  const foreground = disabled ? theme.colors.textMuted : tone === 'secondary' ? theme.colors.text : theme.colors.actionText;
  const resolvedBackground = disabled ? theme.colors.surface : background;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: loading }}
      disabled={disabled || loading}
      style={(state) => [
        styles.button,
        compact && styles.buttonCompact,
        {
          backgroundColor: resolvedBackground,
          borderColor: disabled ? theme.colors.line : tone === 'secondary' ? theme.colors.lineStrong : resolvedBackground,
          opacity: state.pressed ? 0.82 : 1,
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...props}
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={compact ? styles.contentCompact : styles.content}>
        {loading || icon ? (
          <View style={compact ? styles.iconInline : styles.iconSlot}>
            {loading ? <ActivityIndicator color={foreground} /> : icon ? <AppIcon name={icon} size={22} color={foreground} /> : null}
          </View>
        ) : null}
        <Text
          adjustsFontSizeToFit={compact}
          maxFontSizeMultiplier={1.4}
          minimumFontScale={compact ? 0.75 : undefined}
          numberOfLines={compact ? 1 : undefined}
          style={[styles.label, { color: foreground, fontFamily: theme.typography.body }]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: { paddingHorizontal: 12 },
  contentCompact: { maxWidth: '100%', minHeight: 24, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  iconInline: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  content: { width: '100%', minHeight: 24, paddingHorizontal: 30, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  iconSlot: { position: 'absolute', left: 0, top: '50%', marginTop: -12, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1, fontSize: 17, fontWeight: '700', textAlign: 'center' },
});
