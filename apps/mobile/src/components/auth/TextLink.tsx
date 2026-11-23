import React from 'react';
import { Text, TouchableOpacity, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { AUTH_BRAND } from './AuthScreenLayout';

interface Props {
  label: string;
  onPress: () => void;
  prefix?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Inline text action such as "Forgot password?" or "Already have an account? Sign in". */
export function TextLink({ label, onPress, prefix, disabled, style }: Props) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[styles.touch, style]}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
    >
      <Text style={styles.text}>
        {prefix ? <Text style={styles.prefix}>{prefix} </Text> : null}
        <Text style={[styles.link, disabled && styles.disabled]}>{label}</Text>
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  touch: { paddingVertical: 4 },
  text: { fontSize: 14 },
  prefix: { color: '#6B7280' },
  link: { color: AUTH_BRAND, fontWeight: '700' },
  disabled: { color: '#9CA3AF' },
});
