import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { Search, Check } from 'lucide-react-native';
import { filterItemUnits } from '@tally-lake/contracts';
import { BottomSheet } from './BottomSheet';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  visible: boolean;
  title: string;
  selected: string | null;
  /** Unit that cannot be chosen (the primary unit when picking a secondary one). */
  exclude?: string | null;
  onSelect: (code: string) => void;
  onClose: () => void;
}

/** Searchable list of all units of measure. */
export function UnitPickerSheet({ visible, title, selected, exclude, onSelect, onClose }: Props) {
  const [query, setQuery] = useState('');
  const units = useMemo(
    () => filterItemUnits(query).filter((u) => u.code !== exclude),
    [query, exclude]
  );

  const close = () => {
    setQuery('');
    onClose();
  };

  return (
    <BottomSheet visible={visible} title={title} onClose={close}>
      <View style={styles.search}>
        <Search size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search units"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoCorrect={false}
        />
      </View>
      <FlatList
        data={units}
        keyExtractor={(u) => u.code}
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>No unit matches "{query}"</Text>}
        renderItem={({ item }) => {
          const active = item.code === selected;
          return (
            <TouchableOpacity
              style={styles.row}
              onPress={() => {
                onSelect(item.code);
                close();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.code, active && styles.active]}>{item.code}</Text>
              <Text style={styles.label}>{item.label}</Text>
              {active ? <Check size={18} color={colors.brandPrimary} /> : null}
            </TouchableOpacity>
          );
        }}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.xl,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    gap: spacing.sm,
  },
  input: {
    ...typography.bodyLarge,
    flex: 1,
    paddingVertical: spacing.sm,
    color: colors.textPrimary,
  },
  list: { paddingHorizontal: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  code: { ...typography.bodyMedium, fontWeight: '700', color: colors.textPrimary, width: 84 },
  active: { color: colors.brandPrimary },
  label: { ...typography.bodyMedium, color: colors.textSecondary, flex: 1 },
  empty: {
    ...typography.bodyMedium,
    color: colors.textMuted,
    textAlign: 'center',
    padding: spacing.xl,
  },
});
