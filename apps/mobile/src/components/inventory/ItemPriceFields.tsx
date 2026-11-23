import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { sanitizeDecimalInput } from '@tally-lake/contracts';
import { FormSection, Columns } from './FormSection';
import { SwitchRow } from './SwitchRow';
import { Input } from '../Input';
import { priceWarning } from '../../inventory/item-form';
import { colors, spacing, typography } from '../../theme/tokens';
import type { SectionProps } from './form-types';

/** Sale / purchase price per primary unit and the "tax included" switch. */
export function ItemPriceFields({ values, errors, set }: SectionProps) {
  const isProduct = values.kind === 'PRODUCT';
  const warning = priceWarning(values);
  const unitHint = `Per ${values.unit}`;
  return (
    <FormSection>
      <Columns>
        <Input
          label={isProduct ? 'Sale Price' : 'Price'}
          prefix="₹"
          value={values.salePrice}
          onChangeText={(t) => set('salePrice', sanitizeDecimalInput(t, 2))}
          keyboardType="decimal-pad"
          placeholder="Enter price"
          error={errors.salePrice}
          hint={errors.salePrice ? null : unitHint}
          clearable={false}
        />
        {isProduct ? (
          <Input
            label="Purchase Price"
            prefix="₹"
            value={values.purchasePrice}
            onChangeText={(t) => set('purchasePrice', sanitizeDecimalInput(t, 2))}
            keyboardType="decimal-pad"
            placeholder="Enter price"
            error={errors.purchasePrice}
            hint={errors.purchasePrice ? null : 'Used to value opening stock'}
            clearable={false}
          />
        ) : null}
      </Columns>
      {warning ? <Text style={styles.warning}>{warning}</Text> : null}
      <SwitchRow
        boxed
        label={isProduct ? 'Tax included' : 'Tax included in price'}
        hint={values.taxIncluded ? 'Prices include GST' : 'GST is added on top of these prices'}
        value={values.taxIncluded}
        onChange={(v) => set('taxIncluded', v)}
      />
      <Text style={styles.spacer} />
    </FormSection>
  );
}

const styles = StyleSheet.create({
  warning: { ...typography.caption, color: colors.statusWarning, marginBottom: spacing.md },
  spacer: { height: spacing.sm },
});
