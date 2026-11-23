import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { ChevronRight, Plus, type LucideIcon } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  icon: LucideIcon;
  label: string;
  value?: string | null;
  /** Shown instead of a value when empty, as an "Add details" button. */
  emptyAction?: string;
  onPress?: () => void;
  /** Read-only rows have no chevron and are not pressable. */
  readOnly?: boolean;
  testID?: string;
}

/** Icon + label/value row. Empty rows show an outlined "Add details" action. */
export function ProfileRow({
  icon: Icon,
  label,
  value,
  emptyAction,
  onPress,
  readOnly,
  testID,
}: Props) {
  const empty = !value;
  const showAction = empty && !!emptyAction && !readOnly;
  const pressable = !readOnly && !!onPress;

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      disabled={!pressable}
      activeOpacity={0.7}
      accessibilityRole={pressable ? 'button' : undefined}
      testID={testID}
    >
      <Icon size={22} color={colors.textSecondary} strokeWidth={1.75} />
      <View style={styles.body}>
        {showAction ? (
          <Text style={styles.titleOnly}>{label}</Text>
        ) : (
          <>
            <Text style={styles.label}>{label}</Text>
            <Text style={[styles.value, empty && styles.placeholder]} numberOfLines={2}>
              {value || 'Not added'}
            </Text>
          </>
        )}
      </View>
      {showAction ? (
        <View style={styles.actionBtn}>
          <Plus size={14} color={colors.brandPrimary} />
          <Text style={styles.actionText}>{emptyAction}</Text>
        </View>
      ) : pressable ? (
        <ChevronRight size={20} color={colors.brandPrimary} />
      ) : null}
    </TouchableOpacity>
  );
}

export function SectionTitle({ title }: { title: string }) {
  return <Text style={styles.section}>{title}</Text>;
}

export function RowDivider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.bgPrimary,
  },
  body: { flex: 1, marginLeft: spacing.lg, marginRight: spacing.sm },
  label: { ...typography.caption, color: colors.textSecondary },
  value: { ...typography.bodyLarge, color: colors.textPrimary, marginTop: 2 },
  placeholder: { color: colors.textMuted },
  titleOnly: { ...typography.bodyLarge, color: colors.textPrimary },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  actionText: {
    ...typography.caption,
    color: colors.brandPrimary,
    fontWeight: '700',
    marginLeft: 4,
  },
  section: {
    ...typography.caption,
    color: colors.textSecondary,
    backgroundColor: colors.bgSecondary,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  divider: { height: 1, backgroundColor: colors.borderSubtle, marginLeft: 56 },
});
