import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { getCommanderDisplayName, safeCommanderImageUri } from '@/domain/commanders';
import { initialOf } from '@/domain/initial';
import type { CommanderRef } from '@/domain/types';
import { useTheme } from '@/theme/useTheme';

export function CommanderThumbnail({ commander, width = 36 }: { commander: CommanderRef; width?: number }) {
  const { i18n } = useTranslation();
  const theme = useTheme();
  const [failed, setFailed] = useState(false);
  // A different card gets its own chance to load.
  useEffect(() => setFailed(false), [commander.imageUri]);
  const height = Math.round(width * 1.395);

  const uri = safeCommanderImageUri(commander.imageUri);
  if (!uri || failed) {
    return (
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.fallback, { width, height, backgroundColor: theme.colors.atlas, borderColor: theme.colors.line }]}
      >
        <Text maxFontSizeMultiplier={1} style={[styles.initial, { color: theme.colors.textMuted }]}>
          {initialOf(getCommanderDisplayName(commander, i18n.language), 'C')}
        </Text>
      </View>
    );
  }

  return (
    <Image
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onError={() => setFailed(true)}
      resizeMode="contain"
      source={{ uri }}
      style={[styles.image, { width, height, backgroundColor: theme.colors.atlas }]}
    />
  );
}

const styles = StyleSheet.create({
  image: { borderRadius: 5 },
  fallback: { borderRadius: 5, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 13, fontWeight: '800' },
});
