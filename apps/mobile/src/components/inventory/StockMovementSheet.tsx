import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { sanitizeDecimalInput, parseDecimal, type StockMovement } from '@tally-lake/contracts';
import { formatINR, formatQuantity, rupeesToPaise, toLocalDate } from '@tally-lake/core';
import { BottomSheet } from './BottomSheet';
import { Columns } from './FormSection';
import { Button } from '../Button';
import { Input } from '../Input';
import { DatePicker } from '../DatePicker';
import { recordMovementLocal, type LocalItem } from '../../db/inventory-queries';
import {
  defaultPriceFor,
  initialMovementForm,
  parseMovementForm,
  validateMovementForm,
  type MovementDirection,
  type MovementFormErrors,
  type MovementFormValues,
} from '../../inventory/movement-form';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  visible: boolean;
  type: MovementDirection;
  item: LocalItem;
  movements: StockMovement[];
  currentStock: number;
  userId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}

/** Stock In (purchase) / Stock Out (sale) entry with unit toggle, price, date and notes. */
export function StockMovementSheet({
  visible,
  type,
  item,
  movements,
  currentStock,
  userId,
  onClose,
  onSaved,
}: Props) {
  const isIn = type === 'STOCK_IN';
  const [values, setValues] = useState<MovementFormValues>(() =>
    initialMovementForm(item, type, toLocalDate())
  );
  const [errors, setErrors] = useState<MovementFormErrors>({});
  const [notesOpen, setNotesOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setValues(initialMovementForm(item, type, toLocalDate()));
    setErrors({});
    setNotesOpen(false);
  }, [visible, type, item.id]);

  const set = <K extends keyof MovementFormValues>(key: K, value: MovementFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const switchUnit = (unit: string) => {
    if (unit === values.unit) return;
    // Keep a user-typed price; otherwise show the default price for the new unit.
    const wasDefault = values.price === defaultPriceFor(item, type, values.unit);
    setValues((v) => ({
      ...v,
      unit,
      price: wasDefault ? defaultPriceFor(item, type, unit) : v.price,
    }));
    setErrors((e) => ({ ...e, quantity: undefined }));
  };

  const submit = async () => {
    const next = validateMovementForm(values, { type, item, movements, today: toLocalDate() });
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setSaving(true);
    try {
      await recordMovementLocal({
        item,
        movementType: type,
        userId,
        ...parseMovementForm(values, item),
      });
      onSaved();
      onClose();
    } catch (err) {
      setErrors({ quantity: err instanceof Error ? err.message : 'Could not save. Try again.' });
    } finally {
      setSaving(false);
    }
  };

  const qty = parseDecimal(values.quantity, 3) ?? 0;
  const total = rupeesToPaise((parseDecimal(values.price, 2) ?? 0) * qty);
  const units = item.secondaryUnit ? [item.unit, item.secondaryUnit] : [item.unit];
  const label = isIn ? 'Stock In' : 'Stock Out';

  return (
    <BottomSheet
      visible={visible}
      title={label}
      subtitle={isIn ? 'Enter quantity of purchased items' : 'Enter quantity of sold items'}
      onClose={onClose}
      footer={
        <Button title={label} variant={isIn ? 'got' : 'gave'} onPress={submit} loading={saving} />
      }
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={styles.qtyRow}>
          <TextInput
            value={values.quantity}
            onChangeText={(t) => set('quantity', sanitizeDecimalInput(t, 3))}
            placeholder="0"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            autoFocus
            style={styles.qtyInput}
            accessibilityLabel="Quantity"
            maxLength={14}
          />
          <Text style={styles.qtyUnit}>{values.unit}</Text>
        </View>
        {errors.quantity ? (
          <Text style={styles.error}>{errors.quantity}</Text>
        ) : (
          <Text style={styles.stockHint}>
            In stock: {formatQuantity(currentStock)} {item.unit}
          </Text>
        )}

        {units.length > 1 ? (
          <View style={styles.unitRow}>
            <Text style={styles.unitLabel}>{label} unit</Text>
            <View style={styles.segment}>
              {units.map((u) => (
                <TouchableOpacity
                  key={u}
                  onPress={() => switchUnit(u)}
                  style={[styles.segmentBtn, values.unit === u && styles.segmentActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: values.unit === u }}
                >
                  <Text style={[styles.segmentText, values.unit === u && styles.segmentTextActive]}>
                    {u}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}

        <Columns>
          <Input
            label={isIn ? 'Purchase Price' : 'Sale Price'}
            prefix="₹"
            value={values.price}
            onChangeText={(t) => set('price', sanitizeDecimalInput(t, 2))}
            keyboardType="decimal-pad"
            error={errors.price}
            hint={errors.price ? null : `Per ${values.unit}`}
            clearable={false}
          />
          <DatePicker
            label="Date"
            value={values.date}
            onChange={(d) => set('date', d)}
            error={errors.date}
          />
        </Columns>
        {qty > 0 && !errors.price ? (
          <Text style={styles.total}>
            Total {isIn ? 'purchase' : 'sale'}: {formatINR(total)}
          </Text>
        ) : null}

        {notesOpen ? (
          <Input
            label="Notes"
            value={values.note}
            onChangeText={(t) => set('note', t)}
            placeholder="e.g. Bill no. or party name"
            maxLength={250}
            multiline
            error={errors.note}
          />
        ) : (
          <TouchableOpacity onPress={() => setNotesOpen(true)} accessibilityRole="button">
            <Text style={styles.link}>Add Notes (Optional)</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    paddingTop: spacing.md,
  },
  qtyInput: {
    fontSize: 44,
    fontWeight: '700',
    color: colors.textPrimary,
    minWidth: 60,
    textAlign: 'center',
    paddingVertical: 0,
  },
  qtyUnit: { ...typography.headingMedium, color: colors.textPrimary, marginLeft: spacing.xs },
  stockHint: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  error: {
    ...typography.caption,
    color: colors.statusDebit,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  unitLabel: { ...typography.bodyMedium, color: colors.textSecondary },
  segment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  segmentBtn: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs + 2 },
  segmentActive: { backgroundColor: colors.brandPrimary },
  segmentText: { ...typography.caption, fontWeight: '700', color: colors.brandPrimary },
  segmentTextActive: { color: colors.textInverse },
  total: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  link: {
    ...typography.bodyMedium,
    color: colors.brandPrimary,
    fontWeight: '600',
    paddingVertical: spacing.sm,
  },
});
