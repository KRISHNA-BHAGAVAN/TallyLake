import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { Bell, Lock } from 'lucide-react-native';
import { sanitizeDecimalInput } from '@tally-lake/contracts';
import { FormSection, Columns } from './FormSection';
import { Input } from '../Input';
import { DatePicker } from '../DatePicker';
import { colors, spacing, typography } from '../../theme/tokens';
import type { SectionProps } from './form-types';

/** Opening stock with its date, and the low stock alert level. Opening stock is locked on edit. */
export function ItemStockFields({
  values,
  errors,
  set,
  isEdit,
}: SectionProps & { isEdit: boolean }) {
  return (
    <FormSection>
      <Columns>
        <Input
          label="Opening Stock"
          value={values.openingStock}
          onChangeText={(t) => set('openingStock', sanitizeDecimalInput(t, 3))}
          keyboardType="decimal-pad"
          placeholder="Enter count"
          suffix={values.unit}
          error={errors.openingStock}
          editable={!isEdit}
          rightIcon={isEdit ? <Lock size={16} color={colors.textMuted} /> : undefined}
          clearable={false}
        />
        <Input
          label="Low Stock Alert"
          value={values.lowStock}
          onChangeText={(t) => set('lowStock', sanitizeDecimalInput(t, 3))}
          keyboardType="decimal-pad"
          placeholder="Enter count"
          error={errors.lowStock}
          rightIcon={<Bell size={18} color={colors.brandPrimary} />}
          hint={errors.lowStock ? null : 'Alert when stock reaches this'}
          clearable={false}
        />
      </Columns>
      {isEdit ? (
        <Text style={styles.note}>
          Opening stock cannot be changed. Use Stock In / Stock Out instead.
        </Text>
      ) : (
        <View style={styles.date}>
          <DatePicker
            label="As of date"
            value={values.asOfDate}
            onChange={(d) => set('asOfDate', d)}
            error={errors.asOfDate}
          />
        </View>
      )}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  note: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.md },
  date: { marginBottom: spacing.sm },
});
