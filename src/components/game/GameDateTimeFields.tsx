import DateTimePicker, { type DateTimePickerChangeEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { useTheme } from '@/theme/useTheme';
import { formatDate } from '@/domain/dateFormat';

interface GameDateTimeFieldsProps {
  value: number;
  onChange: (value: number) => void;
  locale: string;
  dateLabel: string;
  timeLabel: string;
  maximumDate?: Date;
}

function mergeDate(current: Date, selected: Date, mode: 'date' | 'time'): number {
  const next = new Date(current);
  if (mode === 'date') next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
  else next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
  return next.getTime();
}

export function GameDateTimeFields({ value, onChange, locale, dateLabel, timeLabel, maximumDate }: GameDateTimeFieldsProps) {
  const theme = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const [androidMode, setAndroidMode] = useState<'date' | 'time' | null>(null);
  const shouldStack = fontScale >= 1.35 || width < 360;
  const current = new Date(value);
  const dateText = formatDate(locale, { dateStyle: 'medium' }, current);
  const timeText = formatDate(locale, { hour: '2-digit', minute: '2-digit' }, current);

  const update = (mode: 'date' | 'time') => (_event: DateTimePickerChangeEvent, selected: Date) => {
    if (Platform.OS === 'android') setAndroidMode(null);
    const next = mergeDate(current, selected, mode);
    // The time picker has no upper bound of its own: a later hour today becomes "now".
    onChange(maximumDate ? Math.min(next, Math.max(maximumDate.getTime(), Date.now())) : next);
  };

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.group}>
        <View style={[styles.row, shouldStack && styles.stackedRow, { borderColor: theme.colors.line }]}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.label, { color: theme.colors.text }]}>{dateLabel}</Text>
          <DateTimePicker style={shouldStack ? styles.stackedPicker : undefined} accessibilityLabel={dateLabel} value={current} mode="date" display="compact" locale={locale} {...(maximumDate ? { maximumDate } : {})} onValueChange={update('date')} />
        </View>
        <View style={[styles.row, shouldStack && styles.stackedRow, { borderColor: theme.colors.line }]}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.label, { color: theme.colors.text }]}>{timeLabel}</Text>
          <DateTimePicker style={shouldStack ? styles.stackedPicker : undefined} accessibilityLabel={timeLabel} value={current} mode="time" display="compact" locale={locale} onValueChange={update('time')} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.group}>
      {(['date', 'time'] as const).map((mode) => (
        <Pressable key={mode} accessibilityRole="button" accessibilityLabel={mode === 'date' ? dateLabel : timeLabel} onPress={() => setAndroidMode(mode)} style={[styles.row, shouldStack && styles.stackedRow, { borderColor: theme.colors.line }]}>
          <Text style={[styles.label, { color: theme.colors.text }]}>{mode === 'date' ? dateLabel : timeLabel}</Text>
          <View style={styles.value}><Text style={[styles.valueText, { color: theme.colors.text }]}>{mode === 'date' ? dateText : timeText}</Text><AppIcon name="chevron" size={18} color={theme.colors.textMuted} /></View>
        </Pressable>
      ))}
      {androidMode ? <DateTimePicker value={current} mode={androidMode} {...(androidMode === 'date' && maximumDate ? { maximumDate } : {})} onValueChange={update(androidMode)} onDismiss={() => setAndroidMode(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 0 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 4 },
  stackedRow: { minHeight: 76, alignItems: 'stretch', flexDirection: 'column', gap: 2, paddingVertical: 8 },
  stackedPicker: { alignSelf: 'flex-end' },
  label: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '600' },
  value: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  valueText: { fontSize: 16, fontVariant: ['tabular-nums'] },
});
