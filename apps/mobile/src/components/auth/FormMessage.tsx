import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { AlertCircle, CheckCircle2 } from 'lucide-react-native';
import { colors, radii, spacing } from '../../theme/tokens';

interface Props {
  message: string | null | undefined;
  tone?: 'error' | 'success';
  /** Optional inline action, e.g. a "Sign in" link. */
  action?: React.ReactNode;
}

/** Inline banner for form-level errors and confirmations (no blocking alerts). */
export function FormMessage({ message, tone = 'error', action }: Props) {
  if (!message) return null;
  const isError = tone === 'error';
  const Icon = isError ? AlertCircle : CheckCircle2;
  const color = isError ? colors.statusDebitDark : colors.statusCreditDark;
  return (
    <View
      style={[
        styles.box,
        { backgroundColor: isError ? colors.statusDebitSoft : colors.statusCreditSoft },
      ]}
      accessibilityLiveRegion="polite"
    >
      <Icon size={16} color={color} style={styles.icon} />
      <View style={styles.body}>
        <Text style={[styles.text, { color }]}>{message}</Text>
        {action}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  icon: { marginRight: 8, marginTop: 1 },
  body: { flex: 1 },
  text: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
