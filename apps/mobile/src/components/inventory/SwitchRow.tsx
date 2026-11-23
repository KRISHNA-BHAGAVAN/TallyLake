import React from 'react';
import { View, Text, Switch, StyleSheet } from 'react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  boxed?: boolean;
}

/** Label with a native switch; `boxed` renders it on a soft panel. */
export function SwitchRow({ label, hint, value, onChange, boxed }: Props) {
  return (
    <View style={[styles.row, boxed && styles.boxed]}>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.borderSubtle, true: colors.statusCredit }}
        thumbColor={colors.bgPrimary}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  boxed: {
    backgroundColor: colors.bgCanvas,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: { flex: 1, paddingRight: spacing.md },
  label: { ...typography.bodyMedium, color: colors.textPrimary, fontWeight: '600' },
  hint: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
});
