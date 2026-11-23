import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { CalendarRange } from 'lucide-react-native';
import { PERIOD_LABELS, toLocalDate, type ProfitPeriod } from '@tally-lake/core';
import { BottomSheet } from './BottomSheet';
import { Button } from '../Button';
import { DatePicker } from '../DatePicker';
import { colors, radii, spacing, typography } from '../../theme/tokens';

export type PeriodValue = { type: ProfitPeriod } | { type: 'CUSTOM'; from: string; to: string };

const PRESETS: ProfitPeriod[] = ['TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH'];

/** Returns an error for a custom range, or null when valid. */
export function getRangeIssue(from: string, to: string, today = toLocalDate()): string | null {
  if (!from || !to) return 'Choose both dates';
  if (from > to) return 'Start date must be on or before end date';
  if (to > today) return 'End date cannot be in the future';
  return null;
}

/** Today / Yesterday / This week / This month chips. */
export function PeriodChips({
  value,
  onChange,
}: {
  value: PeriodValue;
  onChange: (v: PeriodValue) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {PRESETS.map((p) => {
        const active = value.type === p;
        return (
          <TouchableOpacity
            key={p}
            style={[styles.chip, active && styles.chipActive]}
            onPress={() => onChange({ type: p })}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>
              {PERIOD_LABELS[p]}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

/** "Custom Date" button + sheet with a validated from/to range. */
export function CustomDateButton({
  value,
  onChange,
}: {
  value: PeriodValue;
  onChange: (v: PeriodValue) => void;
}) {
  const today = toLocalDate();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const active = value.type === 'CUSTOM';

  useEffect(() => {
    if (!open) return;
    setFrom(value.type === 'CUSTOM' ? value.from : today);
    setTo(value.type === 'CUSTOM' ? value.to : today);
    setError(null);
  }, [open]);

  const apply = () => {
    const issue = getRangeIssue(from, to, today);
    if (issue) return setError(issue);
    onChange({ type: 'CUSTOM', from, to });
    setOpen(false);
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.custom, active && styles.chipActive]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
      >
        <CalendarRange size={16} color={active ? colors.brandPrimary : colors.textSecondary} />
        <Text style={[styles.chipText, active && styles.chipTextActive]}>Custom Date</Text>
      </TouchableOpacity>
      <BottomSheet
        visible={open}
        title="Custom date range"
        onClose={() => setOpen(false)}
        footer={<Button title="Apply" onPress={apply} />}
      >
        <View style={styles.range}>
          <View style={styles.flex}>
            <DatePicker
              label="From"
              value={from}
              onChange={(d) => {
                setFrom(d);
                setError(null);
              }}
            />
          </View>
          <View style={styles.flex}>
            <DatePicker
              label="To"
              value={to}
              onChange={(d) => {
                setTo(d);
                setError(null);
              }}
            />
          </View>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  chip: {
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.bgPrimary,
  },
  chipActive: { borderColor: colors.brandPrimary, backgroundColor: colors.brandSoft },
  chipText: { ...typography.bodyMedium, color: colors.textSecondary },
  chipTextActive: { color: colors.brandPrimary, fontWeight: '700' },
  custom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  range: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.xl },
  error: {
    ...typography.caption,
    color: colors.statusDebit,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
});
