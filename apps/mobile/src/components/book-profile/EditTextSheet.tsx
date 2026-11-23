import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  TextInputProps,
} from 'react-native';
import { Button } from '../Button';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  visible: boolean;
  title: string;
  label: string;
  initialValue: string;
  placeholder?: string;
  hint?: string;
  maxLength?: number;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  /** Return an error message to block saving. */
  validate: (value: string) => string | null;
  /** Transforms the value as the user types (e.g. uppercase GSTIN). */
  format?: (value: string) => string;
  /** Show a "Remove" action that saves an empty value. */
  allowClear?: boolean;
  onSave: (value: string) => Promise<void> | void;
  onClose: () => void;
}

/** Bottom sheet with a single validated text field. */
export function EditTextSheet(props: Props) {
  const { visible, title, label, initialValue, validate, format, onSave, onClose } = props;
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setValue(initialValue);
      setError(null);
    }
  }, [visible, initialValue]);

  const submit = async (next = value) => {
    const issue = validate(next);
    if (issue) return setError(issue);
    setSaving(true);
    try {
      await onSave(next.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.sheet}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.label}>{label}</Text>
            <TextInput
              style={[styles.input, error ? styles.inputError : null]}
              value={value}
              onChangeText={(v) => {
                setValue(format ? format(v) : v);
                if (error) setError(null);
              }}
              placeholder={props.placeholder}
              placeholderTextColor={colors.textMuted}
              maxLength={props.maxLength}
              autoCapitalize={props.autoCapitalize ?? 'words'}
              autoCorrect={false}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => submit()}
            />
            {error ? (
              <Text style={styles.error}>{error}</Text>
            ) : props.hint ? (
              <Text style={styles.hint}>{props.hint}</Text>
            ) : null}
            <View style={styles.actions}>
              {props.allowClear && initialValue ? (
                <Button
                  title="Remove"
                  variant="outline"
                  onPress={() => submit('')}
                  style={styles.half}
                />
              ) : null}
              <Button title="Save" onPress={() => submit()} loading={saving} style={styles.grow} />
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bgPrimary,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  title: { ...typography.headingMedium, color: colors.textPrimary, marginBottom: spacing.lg },
  label: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.xs },
  input: {
    ...typography.bodyLarge,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.textPrimary,
  },
  inputError: { borderColor: colors.statusDebit },
  error: { ...typography.caption, color: colors.statusDebit, marginTop: spacing.xs },
  hint: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
  actions: { flexDirection: 'row', marginTop: spacing.xl, gap: spacing.md },
  half: { flex: 1 },
  grow: { flex: 2 },
});
