import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { colors, radii, spacing } from '../../theme/tokens';

export const AUTH_BRAND = '#0D47A1';

interface Props {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  /** Rendered under the card, e.g. "New here? Create account". */
  footer?: React.ReactNode;
  /** Safe-area padding computed by the screen (paddingTop / paddingBottom from insets). */
  safePadding: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/** Shared shell for login, signup and forgot-password: brand header, card, footer. */
export function AuthScreenLayout({
  title,
  subtitle,
  onBack,
  footer,
  safePadding,
  children,
}: Props) {
  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[styles.scroll, safePadding]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.brand}>
          <View style={styles.logoBadge}>
            <Text style={styles.logoText}>TL</Text>
          </View>
          <Text style={styles.brandTitle}>Tally Lake</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.titleRow}>
            {onBack ? (
              <TouchableOpacity
                onPress={onBack}
                style={styles.back}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <ArrowLeft size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            ) : null}
            <Text style={styles.title}>{title}</Text>
          </View>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          {children}
        </View>

        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F4F6' },
  scroll: { padding: spacing.lg, justifyContent: 'center', flexGrow: 1 },
  brand: { alignItems: 'center', marginBottom: spacing.xl },
  logoBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: AUTH_BRAND,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
    elevation: 4,
  },
  logoText: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  brandTitle: { fontSize: 24, color: AUTH_BRAND, fontWeight: '800' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.xl,
    padding: spacing.xl,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  back: { marginRight: spacing.sm, padding: spacing.xs },
  title: { fontSize: 20, fontWeight: '700', color: '#111827', flexShrink: 1 },
  subtitle: { fontSize: 13, color: '#6B7280', marginBottom: spacing.lg, lineHeight: 19 },
  footer: { marginTop: spacing.lg, alignItems: 'center' },
});
