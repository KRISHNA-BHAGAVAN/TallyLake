import React from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { colors, radii, spacing, typography } from '../theme/tokens';

export type ButtonVariant = 'brand' | 'gave' | 'got' | 'outline' | 'secondary';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  icon?: React.ReactNode;
  testID?: string;
}

export function Button({
  title,
  onPress,
  variant = 'brand',
  disabled = false,
  loading = false,
  style,
  textStyle,
  icon,
  testID,
}: ButtonProps) {
  let bgColor: string = colors.brandPrimary;
  let textColor: string = colors.textInverse;
  let borderColor: string = 'transparent';

  switch (variant) {
    case 'gave':
      bgColor = colors.statusDebit;
      textColor = colors.textInverse;
      break;
    case 'got':
      bgColor = colors.statusCredit;
      textColor = colors.textInverse;
      break;
    case 'outline':
      bgColor = 'transparent';
      textColor = colors.textPrimary;
      borderColor = colors.borderSubtle;
      break;
    case 'secondary':
      bgColor = colors.bgSecondary;
      textColor = colors.textPrimary;
      break;
    case 'brand':
    default:
      bgColor = colors.brandPrimary;
      textColor = colors.textInverse;
      break;
  }

  return (
    <TouchableOpacity
      testID={testID}
      activeOpacity={0.8}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        {
          backgroundColor: disabled ? colors.borderSubtle : bgColor,
          borderColor,
          borderWidth: variant === 'outline' ? 1 : 0,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <>
          {icon}
          <Text
            style={[
              styles.text,
              { color: disabled ? colors.textSecondary : textColor },
              icon ? { marginLeft: spacing.xs } : null,
              textStyle,
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
  },
  text: {
    ...typography.bodyMedium,
    fontWeight: '700',
  },
});
