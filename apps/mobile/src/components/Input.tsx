import React, { forwardRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
  NativeSyntheticEvent,
  TextInputFocusEventData,
} from 'react-native';
import { X, AlertCircle } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/tokens';

export interface InputProps extends Omit<TextInputProps, 'style'> {
  /** Label rendered above the input */
  label?: string;
  /** Error message to display; highlights border and displays 12px error text in colors.statusDebit */
  error?: string | null;
  /** Informational helper text below input when no error */
  helperText?: string | null;
  /** Alias for helperText */
  hint?: string | null;
  /** If true, adds a red asterisk next to the label */
  required?: boolean;
  /** If true, displays a clear (X) button when input has text (default: true) */
  clearable?: boolean;
  /** Callback invoked when clear button is pressed */
  onClear?: () => void;
  /** Prefix text placed inside input container */
  prefix?: string;
  /** Suffix text placed inside input container */
  suffix?: string;
  /** Custom left icon or element */
  leftIcon?: React.ReactNode;
  /** Custom right icon or element */
  rightIcon?: React.ReactNode;
  /** Custom wrapper container style */
  containerStyle?: StyleProp<ViewStyle>;
  /** Custom inner input container style */
  inputContainerStyle?: StyleProp<ViewStyle>;
  /** Style applied directly to the TextInput element */
  inputStyle?: StyleProp<TextStyle>;
  /** Optional style prop for backward compatibility */
  style?: StyleProp<TextStyle>;
  /** Style applied to label text */
  labelStyle?: StyleProp<TextStyle>;
  /** Style applied to error message text */
  errorStyle?: StyleProp<TextStyle>;
  /** Style applied to helper text */
  helperStyle?: StyleProp<TextStyle>;
}

export const Input = forwardRef<TextInput, InputProps>(function Input(
  {
    label,
    error,
    helperText,
    hint,
    required = false,
    clearable = true,
    onClear,
    prefix,
    suffix,
    leftIcon,
    rightIcon,
    containerStyle,
    inputContainerStyle,
    inputStyle,
    style,
    labelStyle,
    errorStyle,
    helperStyle,
    value,
    onChangeText,
    onFocus,
    onBlur,
    editable = true,
    placeholderTextColor,
    multiline = false,
    testID,
    ...rest
  },
  ref
) {
  const [isFocused, setIsFocused] = useState(false);

  const effectiveHelper = error ? null : helperText || hint || null;
  const showError = Boolean(error);
  const showClear = Boolean(clearable && editable && value && value.length > 0);

  const handleFocus = (e: NativeSyntheticEvent<TextInputFocusEventData>) => {
    setIsFocused(true);
    onFocus?.(e);
  };

  const handleBlur = (e: NativeSyntheticEvent<TextInputFocusEventData>) => {
    setIsFocused(false);
    onBlur?.(e);
  };

  const handleClear = () => {
    onChangeText?.('');
    onClear?.();
  };

  let borderColor: string = colors.borderSubtle;
  let borderWidth = 1;
  let backgroundColor: string = colors.bgSecondary;

  if (!editable) {
    borderColor = colors.borderLight;
    backgroundColor = colors.bgSecondary;
  } else if (showError) {
    borderColor = colors.statusDebit;
    borderWidth = 1.5;
    backgroundColor = colors.bgPrimary;
  } else if (isFocused) {
    borderColor = colors.brandPrimary;
    borderWidth = 1.5;
    backgroundColor = colors.bgPrimary;
  }

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <View style={styles.labelRow}>
          <Text style={[styles.label, labelStyle]}>
            {label}
            {required && <Text style={styles.requiredAsterisk}> *</Text>}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.inputContainer,
          {
            borderColor,
            borderWidth,
            backgroundColor,
            opacity: editable ? 1 : 0.7,
          },
          multiline && styles.multilineContainer,
          inputContainerStyle,
        ]}
      >
        {leftIcon ? <View style={styles.leftIconContainer}>{leftIcon}</View> : null}
        {prefix ? <Text style={styles.prefixText}>{prefix}</Text> : null}

        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          onFocus={handleFocus}
          onBlur={handleBlur}
          editable={editable}
          multiline={multiline}
          placeholderTextColor={placeholderTextColor || colors.textMuted}
          style={[
            styles.input,
            multiline && styles.multilineInput,
            !editable && styles.disabledInput,
            inputStyle,
            style,
          ]}
          accessible={true}
          accessibilityLabel={label || rest.placeholder}
          accessibilityHint={showError && error ? error : effectiveHelper || undefined}
          accessibilityState={{ disabled: !editable }}
          testID={testID}
          {...rest}
        />

        {showClear ? (
          <TouchableOpacity
            onPress={handleClear}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel="Clear text"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.clearBtn}
          >
            <X size={16} color={colors.textMuted} strokeWidth={2.5} />
          </TouchableOpacity>
        ) : null}

        {suffix ? <Text style={styles.suffixText}>{suffix}</Text> : null}
        {rightIcon ? <View style={styles.rightIconContainer}>{rightIcon}</View> : null}
      </View>

      {showError && error ? (
        <View style={styles.errorRow}>
          <AlertCircle
            size={13}
            color={colors.statusDebit}
            strokeWidth={2.2}
            style={styles.errorIcon}
          />
          <Text style={[styles.errorText, errorStyle]}>{error}</Text>
        </View>
      ) : effectiveHelper ? (
        <Text style={[styles.helperText, helperStyle]}>{effectiveHelper}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  label: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  requiredAsterisk: {
    color: colors.statusDebit,
    fontWeight: '700',
    fontSize: 14,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  multilineContainer: {
    minHeight: 84,
    alignItems: 'flex-start',
    paddingVertical: spacing.sm,
  },
  input: {
    flex: 1,
    fontFamily: 'Segoe UI',
    fontSize: 15,
    color: colors.textPrimary,
    paddingVertical: spacing.sm,
    paddingHorizontal: 0,
    minHeight: 24,
  },
  multilineInput: {
    textAlignVertical: 'top',
    minHeight: 64,
  },
  disabledInput: {
    color: colors.textMuted,
  },
  leftIconContainer: {
    marginRight: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightIconContainer: {
    marginLeft: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prefixText: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
    marginRight: spacing.xs,
  },
  suffixText: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
    marginLeft: spacing.xs,
  },
  clearBtn: {
    padding: spacing.xs,
    marginLeft: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  errorIcon: {
    marginRight: 4,
  },
  errorText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusDebit,
    fontWeight: '500',
    lineHeight: 16,
    flex: 1,
  },
  helperText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    lineHeight: 16,
  },
});
