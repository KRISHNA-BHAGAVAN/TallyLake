import React, { useState } from 'react';
import { Text, StyleSheet, View } from 'react-native';
import { sanitizeDecimalInput } from '@tally-lake/contracts';
import { FormSection, Columns } from './FormSection';
import { SelectField } from './SelectField';
import { SwitchRow } from './SwitchRow';
import { UnitPickerSheet } from './UnitPickerSheet';
import { Input } from '../Input';
import { colors, spacing, typography } from '../../theme/tokens';
import type { SectionProps } from './form-types';

/** Primary unit, optional secondary unit and conversion ("1 BAG = 50 KGS"). */
export function ItemUnitFields({ values, errors, set }: SectionProps) {
  const [picker, setPicker] = useState<'primary' | 'secondary' | null>(null);
  const isProduct = values.kind === 'PRODUCT';

  const toggleSecondary = (on: boolean) => {
    set('hasSecondary', on);
    if (!on) {
      set('secondaryUnit', null);
      set('conversion', '');
    }
  };

  return (
    <FormSection>
      {/* Primary Unit Dropdown with explicit label */}
      <SelectField
        label={isProduct ? 'Primary Unit' : 'Unit'}
        required
        value={values.unit}
        placeholder="Choose unit"
        onPress={() => setPicker('primary')}
        error={errors.unit}
      />

      {/* Secondary Unit Switch for products */}
      {isProduct ? (
        <View style={styles.secondaryToggleRow}>
          <SwitchRow
            label="Add Secondary unit?"
            value={values.hasSecondary}
            onChange={toggleSecondary}
          />
        </View>
      ) : null}

      {/* Secondary Unit and Conversion Fields when enabled */}
      {isProduct && values.hasSecondary ? (
        <>
          <Columns>
            <SelectField
              label="Secondary Unit"
              required
              value={values.secondaryUnit}
              placeholder="Unit"
              onPress={() => setPicker('secondary')}
              error={errors.secondaryUnit}
            />
            <Input
              label="Conversion"
              required
              value={values.conversion}
              onChangeText={(t) => set('conversion', sanitizeDecimalInput(t, 4))}
              keyboardType="decimal-pad"
              placeholder="e.g. 50"
              error={errors.conversion}
              clearable={false}
            />
          </Columns>
          {values.secondaryUnit && values.conversion ? (
            <Text style={styles.hint}>
              1 {values.unit} = {values.conversion} {values.secondaryUnit}
            </Text>
          ) : null}
        </>
      ) : null}

      <UnitPickerSheet
        visible={picker !== null}
        title={picker === 'secondary' ? 'Secondary unit' : 'Primary unit'}
        selected={picker === 'secondary' ? values.secondaryUnit : values.unit}
        exclude={picker === 'secondary' ? values.unit : values.secondaryUnit}
        onSelect={(code) => set(picker === 'secondary' ? 'secondaryUnit' : 'unit', code)}
        onClose={() => setPicker(null)}
      />
    </FormSection>
  );
}

const styles = StyleSheet.create({
  secondaryToggleRow: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  hint: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: -spacing.xs,
    marginBottom: spacing.md,
  },
});
