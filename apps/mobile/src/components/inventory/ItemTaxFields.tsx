import React, { useState } from 'react';
import { Text, TouchableOpacity, StyleSheet, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { parseDecimal, sanitizeDecimalInput } from '@tally-lake/contracts';
import { FormSection, Columns } from './FormSection';
import { GstPickerSheet, type GstChoice } from './GstPickerSheet';
import { Input } from '../Input';
import { colors, spacing, typography } from '../../theme/tokens';
import type { SectionProps } from './form-types';

/** Collapsible HSN (products) / SAC (services) code and GST % / Cess % fields. */
export function ItemTaxFields({ values, errors, set }: SectionProps) {
  const hasTax = !!(values.hsn || values.gstOption || values.gstRateText);
  const [open, setOpen] = useState(hasTax);
  const [picker, setPicker] = useState(false);
  const isProduct = values.kind === 'PRODUCT';
  const codeLabel = isProduct ? 'HSN' : 'SAC Code';
  const isCustom = values.gstOption === 'CUSTOM';

  const handleDirectGstChange = (text: string) => {
    const cleaned = sanitizeDecimalInput(text.replace(/[^0-9.]/g, ''), 3);
    set('gstRateText', cleaned);
    if (!cleaned) {
      set('gstOption', null);
      set('gstRate', null);
      set('cessRate', null);
      set('cessRateText', '');
      return;
    }
    const num = parseDecimal(cleaned, 3);
    set('gstRate', num);
    set('gstOption', 'RATE');
  };

  const handleCustomGstChange = (text: string) => {
    const cleaned = sanitizeDecimalInput(text.replace(/[^0-9.]/g, ''), 3);
    set('gstRateText', cleaned);
    set('gstRate', parseDecimal(cleaned, 3));
  };

  const handleCustomCessChange = (text: string) => {
    const cleaned = sanitizeDecimalInput(text.replace(/[^0-9.]/g, ''), 3);
    set('cessRateText', cleaned);
    set('cessRate', parseDecimal(cleaned, 3));
  };

  const handleGstConfirm = (choice: GstChoice) => {
    set('gstOption', choice.gstOption);
    set('gstRate', choice.gstRate);
    set('cessRate', choice.cessRate);
    if (choice.gstOption === 'CUSTOM') {
      set('gstRateText', choice.gstRate != null ? String(choice.gstRate) : '');
      set('cessRateText', choice.cessRate != null ? String(choice.cessRate) : '');
    } else if (choice.gstOption === 'RATE' && choice.gstRate != null) {
      set('gstRateText', String(choice.gstRate));
      set('cessRateText', '');
    } else {
      set('gstRateText', '');
      set('cessRateText', '');
    }
  };

  const gstValue =
    values.gstOption === 'EXEMPT'
      ? 'Exempted'
      : values.gstRateText || (values.gstRate != null ? String(values.gstRate) : '');

  const chevronTrigger = (
    <TouchableOpacity
      onPress={() => setPicker(true)}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      accessibilityRole="button"
      accessibilityLabel="Select GST % from dropdown"
      style={styles.chevronButton}
      testID="gst-chevron-trigger"
    >
      <ChevronDown size={20} color={colors.brandPrimary} />
    </TouchableOpacity>
  );

  if (!open && !errors.hsn && !errors.gstRate && !errors.cessRate) {
    return (
      <TouchableOpacity
        style={styles.link}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
      >
        <Text style={styles.linkText}>
          {isProduct ? 'Add HSN and GST details' : 'Add SAC Code & GST %'}
        </Text>
      </TouchableOpacity>
    );
  }

  return (
    <FormSection>
      {!isCustom ? (
        <Columns>
          <Input
            label={codeLabel}
            value={values.hsn}
            onChangeText={(t) => set('hsn', t.replace(/\D/g, '').slice(0, 8))}
            keyboardType="number-pad"
            placeholder={isProduct ? 'Enter HSN' : 'e.g. 998313'}
            error={errors.hsn}
            hint={errors.hsn ? null : isProduct ? '4, 6 or 8 digits' : '6 digits, starts with 99'}
            clearable={false}
          />
          <Input
            label="GST %"
            value={gstValue}
            onChangeText={handleDirectGstChange}
            keyboardType="decimal-pad"
            placeholder="Enter GST %"
            suffix={values.gstOption === 'EXEMPT' ? undefined : '%'}
            error={errors.gstRate}
            rightIcon={chevronTrigger}
            clearable={false}
          />
        </Columns>
      ) : (
        <>
          <Input
            label={codeLabel}
            value={values.hsn}
            onChangeText={(t) => set('hsn', t.replace(/\D/g, '').slice(0, 8))}
            keyboardType="number-pad"
            placeholder={isProduct ? 'Enter HSN' : 'e.g. 998313'}
            error={errors.hsn}
            hint={errors.hsn ? null : isProduct ? '4, 6 or 8 digits' : '6 digits, starts with 99'}
            clearable={false}
          />
          <Columns>
            <Input
              label="GST %"
              required
              value={values.gstRateText || (values.gstRate != null ? String(values.gstRate) : '')}
              onChangeText={handleCustomGstChange}
              keyboardType="decimal-pad"
              placeholder="e.g. 18"
              suffix="%"
              error={errors.gstRate}
              rightIcon={chevronTrigger}
              clearable={false}
            />
            <Input
              label="Cess %"
              value={values.cessRateText || (values.cessRate != null ? String(values.cessRate) : '')}
              onChangeText={handleCustomCessChange}
              keyboardType="decimal-pad"
              placeholder="Optional"
              suffix="%"
              error={errors.cessRate}
              clearable={false}
            />
          </Columns>
        </>
      )}

      <GstPickerSheet
        visible={picker}
        value={values}
        onConfirm={handleGstConfirm}
        onClose={() => setPicker(false)}
      />
    </FormSection>
  );
}

const styles = StyleSheet.create({
  link: {
    backgroundColor: colors.bgPrimary,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  linkText: { ...typography.bodyMedium, color: colors.brandPrimary, fontWeight: '700' },
  chevronButton: {
    padding: spacing.xs,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
