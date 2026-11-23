import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Search, ArrowDownUp, X, Check } from 'lucide-react-native';
import { BottomSheet } from './BottomSheet';
import { SORT_LABELS, type ItemSort } from '../../inventory/inventory-metrics';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  query: string;
  onQuery: (q: string) => void;
  placeholder: string;
  sort: ItemSort;
  onSort: (s: ItemSort) => void;
  sortOptions: ItemSort[];
}

/** Search box with a sort button that opens a sort sheet. */
export function ItemsToolbar({ query, onQuery, placeholder, sort, onSort, sortOptions }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.row}>
      <View style={styles.search}>
        <Search size={18} color={colors.brandPrimary} />
        <TextInput
          value={query}
          onChangeText={onQuery}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoCorrect={false}
          returnKeyType="search"
        />
        {query ? (
          <TouchableOpacity onPress={() => onQuery('')} accessibilityLabel="Clear search">
            <X size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>
      <TouchableOpacity
        style={styles.sort}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
      >
        <ArrowDownUp size={20} color={colors.brandPrimary} />
        <Text style={styles.sortText}>Sort</Text>
      </TouchableOpacity>
      <BottomSheet visible={open} title="Sort by" onClose={() => setOpen(false)}>
        {sortOptions.map((key) => (
          <TouchableOpacity
            key={key}
            style={styles.option}
            onPress={() => {
              onSort(key);
              setOpen(false);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: sort === key }}
          >
            <Text style={[styles.optionText, sort === key && styles.optionActive]}>
              {SORT_LABELS[key]}
            </Text>
            {sort === key ? <Check size={18} color={colors.brandPrimary} /> : null}
          </TouchableOpacity>
        ))}
      </BottomSheet>
    </View>
  );
}

/** "All Items" / "Low Stock" filter chips. */
export function StockFilterChips(props: {
  lowOnly: boolean;
  onChange: (low: boolean) => void;
  lowCount: number;
}) {
  const chip = (label: string, active: boolean, onPress: () => void, dot?: boolean) => (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
      {dot ? <View style={styles.dot} /> : null}
    </TouchableOpacity>
  );
  return (
    <View style={styles.chips}>
      {chip('All Items', !props.lowOnly, () => props.onChange(false))}
      {chip('Low Stock', props.lowOnly, () => props.onChange(true), props.lowCount > 0)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.bgPrimary,
  },
  input: {
    ...typography.bodyLarge,
    flex: 1,
    paddingVertical: spacing.sm + 2,
    color: colors.textPrimary,
  },
  sort: { alignItems: 'center' },
  sortText: { ...typography.caption, color: colors.brandPrimary },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  optionText: { ...typography.bodyLarge, color: colors.textPrimary },
  optionActive: { color: colors.brandPrimary, fontWeight: '700' },
  chips: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  chip: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.full,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.bgPrimary,
  },
  chipActive: { borderColor: colors.brandPrimary, backgroundColor: colors.brandSoft },
  chipText: { ...typography.bodyMedium, color: colors.textSecondary },
  chipTextActive: { color: colors.brandPrimary, fontWeight: '700' },
  dot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.statusWarning,
  },
});
