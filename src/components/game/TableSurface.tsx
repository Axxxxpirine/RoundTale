import type { PropsWithChildren } from 'react';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

// Swap the frame dimensions before rotating, including for a counter sheet
// which can be smaller than the game window.
export function TableSurface({ sideways, flipped, children }: PropsWithChildren<{ sideways: boolean; flipped: boolean }>) {
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const rotation = sideways ? (flipped ? '90deg' : '-90deg') : (flipped ? '180deg' : '0deg');
  return (
    <View style={styles.host} onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}>
      <View style={[
        sideways ? { width: height, height: width } : styles.full,
        { transform: [{ rotate: rotation }] },
      ]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%', height: '100%' },
});
