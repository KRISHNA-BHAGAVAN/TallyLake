import React, { useState } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, Modal, Pressable } from 'react-native';
import { Camera, ImageIcon, Store, Trash2 } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  uri: string | null;
  editable: boolean;
  onPick: (source: 'camera' | 'library') => void;
  onRemove: () => void;
}

const SIZE = 112;

/** Book photo / logo with a camera badge and a choose-source sheet. */
export function BookLogo({ uri, editable, onPick, onRemove }: Props) {
  const [sheet, setSheet] = useState(false);
  const choose = (fn: () => void) => {
    setSheet(false);
    fn();
  };

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity
        disabled={!editable}
        onPress={() => setSheet(true)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={uri ? 'Change book photo' : 'Add book photo'}
      >
        <View style={styles.circle}>
          {uri ? (
            <Image source={{ uri }} style={styles.image} />
          ) : (
            <Store size={48} color={colors.textMuted} strokeWidth={1.5} />
          )}
        </View>
        {editable ? (
          <View style={styles.badge}>
            <Camera size={18} color={colors.textInverse} />
          </View>
        ) : null}
      </TouchableOpacity>
      {editable ? (
        <Text style={styles.caption} onPress={() => setSheet(true)}>
          {uri ? 'Change photo' : 'Add photo'}
        </Text>
      ) : null}

      <Modal
        visible={sheet}
        transparent
        animationType="fade"
        onRequestClose={() => setSheet(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setSheet(false)}>
          <Pressable style={styles.sheet}>
            <Text style={styles.sheetTitle}>Book photo</Text>
            <SheetOption
              icon={Camera}
              label="Take photo"
              onPress={() => choose(() => onPick('camera'))}
            />
            <SheetOption
              icon={ImageIcon}
              label="Choose from gallery"
              onPress={() => choose(() => onPick('library'))}
            />
            {uri ? (
              <SheetOption
                icon={Trash2}
                label="Remove photo"
                danger
                onPress={() => choose(onRemove)}
              />
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function SheetOption({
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

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center', paddingVertical: spacing.xl, backgroundColor: colors.bgPrimary },
  circle: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.bgSecondary,
    borderWidth: 3,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { width: SIZE, height: SIZE },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.bgPrimary,
  },
  caption: {
    ...typography.bodyMedium,
    color: colors.brandPrimary,
    fontWeight: '600',
    marginTop: spacing.sm,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bgPrimary,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingVertical: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  sheetTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  optionText: { ...typography.bodyLarge, marginLeft: spacing.lg },
});
