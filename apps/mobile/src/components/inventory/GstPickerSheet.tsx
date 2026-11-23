import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { CircleCheck, Circle } from 'lucide-react-native';
import { GST_RATES, gstBreakup, type GstOption } from '@tally-lake/contracts';
import { BottomSheet } from './BottomSheet';
import { colors, spacing, typography } from '../../theme/tokens';

export interface GstChoice {
  gstOption: GstOption | null;
  gstRate: number | null;
  cessRate: number | null;
}

interface Props {
  visible: boolean;
  value: GstChoice;
  onConfirm: (choice: GstChoice) => void;
  onClose: () => void;
}

/** GST slab picker sheet with standard rates, Tax Exempted, and Custom Tax. */
export function GstPickerSheet({ visible, value, onConfirm, onClose }: Props) {
  const currentOption = value.gstOption;
  const currentRate = value.gstRate;

  const selectOption = (choice: GstChoice) => {
    onConfirm(choice);
    onClose();
  };

  const option = (
    key: string,
    active: boolean,
    title: string,
    sub: string | null,
    onPress: () => void
  ) => (
    <TouchableOpacity
      key={key}
      style={styles.row}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
    >
      <View style={styles.flex}>
        <Text style={styles.title}>{title}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {active ? (
        <CircleCheck size={22} color={colors.brandPrimary} />
      ) : (
        <Circle size={22} color={colors.borderSubtle} />
      )}
    </TouchableOpacity>
  );

  return (
    <BottomSheet visible={visible} title="Select GST %" onClose={onClose}>
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {option(
          'exempt',
          currentOption === 'EXEMPT',
          'Tax Exempted',
          'No GST applies to this item',
          () => selectOption({ gstOption: 'EXEMPT', gstRate: null, cessRate: null })
        )}
        {GST_RATES.map((rate) =>
          option(
            String(rate),
            currentOption === 'RATE' && currentRate === rate,
            rate === 0 ? '0% (No GST)' : `${rate}%`,
            rate === 0 ? null : gstBreakup(rate),
            () => selectOption({ gstOption: 'RATE', gstRate: rate, cessRate: null })
          )
        )}
        {option(
          'custom',
          currentOption === 'CUSTOM',
          'Custom Tax',
          'Enter custom GST % and optional Cess % in form',
          () =>
            selectOption({
              gstOption: 'CUSTOM',
              gstRate: value.gstRate,
              cessRate: value.cessRate,
            })
        )}
        {currentOption !== null ? (
          <TouchableOpacity
            onPress={() => selectOption({ gstOption: null, gstRate: null, cessRate: null })}
            style={styles.clear}
          >
            <Text style={styles.clearText}>Clear GST</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  title: { ...typography.headingSmall, color: colors.textPrimary },
  sub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  clear: { paddingVertical: spacing.lg },
  clearText: { ...typography.bodyMedium, color: colors.brandPrimary, fontWeight: '600' },
});
