import React from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { Package, Wrench } from 'lucide-react-native';
import { colors, radii } from '../../theme/tokens';

interface Props {
  uri: string | null;
  kind: 'PRODUCT' | 'SERVICE';
  size?: number;
}

/** Item photo, or a neutral product / service icon when there is none. */
export function ItemThumb({ uri, kind, size = 56 }: Props) {
  const Icon = kind === 'SERVICE' ? Wrench : Package;
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      {uri ? (
        <Image source={{ uri }} style={styles.image} accessibilityIgnoresInvertColors />
      ) : (
        <Icon size={size * 0.45} color={colors.textMuted} strokeWidth={1.6} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radii.md,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
});
