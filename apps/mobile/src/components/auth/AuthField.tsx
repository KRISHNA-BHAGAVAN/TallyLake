import React, { forwardRef, useState } from 'react';
import { View, Text, TextInput, TextInputProps, StyleSheet, TouchableOpacity } from 'react-native';
import { Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { colors, radii, spacing } from '../../theme/tokens';

interface Props extends Omit<TextInputProps, 'style'> {
  label: string;
  icon?: LucideIcon;
  /** Fixed text before the input, e.g. "+91". */
  prefix?: string;
  error?: string | null;
  hint?: string | null;
  optional?: boolean;
  /** Renders a show/hide toggle and hides the value by default. */
  password?: boolean;
}

/** Labeled text input with icon, inline error and optional password visibility toggle. */
export const AuthField = forwardRef<TextInput, Props>(function AuthField(
  { label, icon: Icon, prefix, error, hint, optional, password, onFocus, onBlur, ...inputProps },
  ref
) {
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.statusDebit : focused ? '#0D47A1' : '#E5E7EB';

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>
        {label}
        {optional ? <Text style={styles.optional}> (Optional)</Text> : null}
      </Text>
      <View style={[styles.row, { borderColor }]}>
        {Icon ? <Icon size={18} color={colors.textSecondary} style={styles.icon} /> : null}
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          ref={ref}
          style={styles.input}
          placeholderTextColor={colors.textMuted}
          {...inputProps}
          secureTextEntry={password ? hidden : inputProps.secureTextEntry}
          autoCapitalize={password ? 'none' : inputProps.autoCapitalize}
          autoCorrect={password ? false : inputProps.autoCorrect}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
        />
        {password ? (
          <TouchableOpacity
            onPress={() => setHidden((h) => !h)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
          >
            {hidden ? (
              <Eye size={18} color={colors.textSecondary} />
            ) : (
              <EyeOff size={18} color={colors.textSecondary} />
            )}
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: { marginBottom: spacing.md },
  label: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: spacing.xs },
  optional: { fontWeight: '400', color: colors.textMuted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  icon: { marginRight: 8 },
  prefix: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginRight: 8,
    paddingRight: 8,
    borderRightWidth: 1,
    borderRightColor: '#E5E7EB',
  },
  input: { flex: 1, paddingVertical: 12, color: '#111827', fontSize: 15 },
  error: { fontSize: 12, color: colors.statusDebit, marginTop: 4 },
  hint: { fontSize: 12, color: colors.textSecondary, marginTop: 4 },
});
