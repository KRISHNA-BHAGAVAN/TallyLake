import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  label?: string;
  value: string | null;
  placeholder: string;
  onPress: () => void;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
}

/** Dropdown-looking field that opens a picker sheet. */
export function SelectField({
  label,
  value,
  placeholder,
  onPress,
  error,
  required,
  disabled,
}: Props) {
  return (
    <View style={styles.wrapper}>
      {label ? (
        <Text style={styles.label}>
          {label}
          {required ? <Text style={styles.star}> *</Text> : null}
        </Text>
      ) : null}
      <TouchableOpacity
        style={[styles.field, error ? styles.fieldError : null, disabled && styles.disabled]}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${value ?? placeholder}` : (value ?? placeholder)}
      >
        <Text style={[styles.value, !value && styles.placeholder]} numberOfLines={1}>
          {value ?? placeholder}
        </Text>
        <ChevronDown size={20} color={colors.brandPrimary} />
      </TouchableOpacity>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: spacing.md },
  label: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.xs },
  star: { color: colors.statusDebit },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    backgroundColor: colors.bgPrimary,
  },
  fieldError: { borderColor: colors.statusDebit },
  disabled: { backgroundColor: colors.bgSecondary },
  value: { ...typography.bodyLarge, color: colors.textPrimary, flex: 1, fontWeight: '600' },
  placeholder: { color: colors.textMuted, fontWeight: '400' },
  error: { ...typography.caption, color: colors.statusDebit, marginTop: spacing.xs },
});
