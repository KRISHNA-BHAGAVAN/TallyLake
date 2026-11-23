import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { X } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface CreateBookSectionProps {
  newBookName: string;
  onNameChange: (val: string) => void;
  submitting: boolean;
  onClose: () => void;
  onCreate: () => void;
}

export function CreateBookSection({
  newBookName,
  onNameChange,
  submitting,
  onClose,
  onCreate,
}: CreateBookSectionProps) {
  const isButtonDisabled = !newBookName.trim() || submitting;

  return (
    <View style={styles.createContainer}>
      <View style={styles.createHeader}>
        <Text style={styles.createTitle}>Create New Khatabook</Text>
        <TouchableOpacity
          onPress={onClose}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <X size={22} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <Text style={styles.inputLabel}>Business / Shop Name</Text>
      <TextInput
        style={styles.textInput}
        placeholder="e.g. Sri Krishna Foods, HTML Constructions"
        placeholderTextColor={colors.textSecondary}
        value={newBookName}
        onChangeText={onNameChange}
        autoFocus
        maxLength={80}
      />

      <TouchableOpacity
        style={[styles.primaryActionButton, isButtonDisabled && styles.disabledButton]}
        onPress={onCreate}
        disabled={isButtonDisabled}
        activeOpacity={0.8}
        testID="submit-create-book-btn"
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" size="small" />
        ) : (
          <Text style={styles.primaryActionButtonText}>CREATE AND OPEN BOOK</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  createContainer: {
    paddingVertical: spacing.md,
  },
  createHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  createTitle: {
    ...typography.headingSmall,
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  inputLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  textInput: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 16,
    color: '#111827',
    marginBottom: spacing.lg,
    fontFamily: 'Segoe UI',
  },
  primaryActionButton: {
    backgroundColor: '#0D47A1',
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: spacing.xs,
  },
  disabledButton: {
    opacity: 0.5,
  },
  primaryActionButtonText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
});
