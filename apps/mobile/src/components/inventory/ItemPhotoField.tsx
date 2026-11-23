import React, { useState } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { Camera, ImageIcon, Plus, Trash2 } from 'lucide-react-native';
import { BottomSheet } from './BottomSheet';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  uri: string | null;
  onPick: (source: 'camera' | 'library') => void;
  onRemove: () => void;
}

/** Square photo box with a badge; opens camera / gallery / remove options. */
export function ItemPhotoField({ uri, onPick, onRemove }: Props) {
  const [open, setOpen] = useState(false);
  const choose = (fn: () => void) => {
    setOpen(false);
    fn();
  };
  return (
    <>
      <TouchableOpacity
        style={styles.box}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={uri ? 'Change item photo' : 'Add item photo'}
      >
        {uri ? (
          <Image source={{ uri }} style={styles.image} />
        ) : (
          <>
            <Camera size={26} color={colors.textMuted} />
            <Text style={styles.caption}>Photo</Text>
          </>
        )}
        <View style={styles.badge}>
          <Plus size={14} color={colors.textInverse} strokeWidth={3} />
        </View>
      </TouchableOpacity>
      <BottomSheet visible={open} title="Item photo" onClose={() => setOpen(false)}>
        <Option icon={Camera} label="Take photo" onPress={() => choose(() => onPick('camera'))} />
        <Option
          icon={ImageIcon}
          label="Choose from gallery"
          onPress={() => choose(() => onPick('library'))}
        />
        {uri ? (
          <Option icon={Trash2} label="Remove photo" danger onPress={() => choose(onRemove)} />
        ) : null}
      </BottomSheet>
    </>
  );
}

function Option({
  icon: Icon,
  label,
  onPress,
  danger,
}: {
  icon: typeof Camera;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const color = danger ? colors.statusDebit : colors.textPrimary;
  return (
    <TouchableOpacity style={styles.option} onPress={onPress} accessibilityRole="button">
      <Icon size={20} color={color} />
      <Text style={[styles.optionText, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const SIZE = 76;
const styles = StyleSheet.create({
  box: {
    width: SIZE,
    height: SIZE,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: { width: SIZE - 2, height: SIZE - 2, borderRadius: radii.md },
  caption: { ...typography.caption, color: colors.brandPrimary, marginTop: 2 },
  badge: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  optionText: { ...typography.bodyLarge, fontWeight: '600' },
});
