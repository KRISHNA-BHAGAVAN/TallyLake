import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/auth-context';
import { colors, radii, spacing, typography } from '../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './Button';

export function AppLockOverlay() {
  const { t } = useTranslation();
  const { isAppLocked, unlockWithPin, unlockWithBiometrics } = useAuth();
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  if (!isAppLocked) return null;

  const handleDigit = (digit: string) => {
    if (pin.length < 4) {
      const nextPin = pin + digit;
      setPin(nextPin);
      if (nextPin.length === 4) {
        unlockWithPin(nextPin).then((success) => {
          if (!success) {
            setError(true);
            setTimeout(() => {
              setPin('');
              setError(false);
            }, 600);
          }
        });
      }
    }
  };

  const handleBackspace = () => {
    setPin((p) => p.slice(0, -1));
    setError(false);
  };

  return (
    <Modal visible={isAppLocked} animationType="fade" transparent={false}>
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top, spacing.xl),
            paddingBottom: Math.max(insets.bottom, spacing.xl),
          },
        ]}
      >
        <Text style={styles.title}>{t('auth.appLockTitle')}</Text>
        <Text style={styles.subtitle}>Tally Lake</Text>

        <View style={styles.dotsRow}>
          {[0, 1, 2, 3].map((idx) => (
            <View
              key={idx}
              style={[styles.dot, pin.length > idx && styles.dotFilled, error && styles.dotError]}
            />
          ))}
        </View>

        {error && <Text style={styles.errorText}>{t('auth.invalidPin')}</Text>}

        {/* Numeric keypad */}
        <View style={styles.keypad}>
          {[
            ['1', '2', '3'],
            ['4', '5', '6'],
            ['7', '8', '9'],
            ['', '0', '⌫'],
          ].map((row, rowIdx) => (
            <View key={rowIdx} style={styles.keypadRow}>
              {row.map((item, colIdx) => (
                <TouchableOpacity
                  key={colIdx}
                  style={styles.key}
                  disabled={item === ''}
                  onPress={() => {
                    if (item === '⌫') {
                      handleBackspace();
                    } else if (item !== '') {
                      handleDigit(item);
                    }
                  }}
                >
                  <Text style={styles.keyText}>{item}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ))}
        </View>

        <Button
          title={t('auth.unlockWithBiometrics')}
          variant="outline"
          onPress={unlockWithBiometrics}
          style={styles.bioButton}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    marginBottom: spacing.xxxl,
  },
  dotsRow: {
    flexDirection: 'row',
    marginBottom: spacing.xl,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.borderSubtle,
    marginHorizontal: spacing.md,
  },
  dotFilled: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  dotError: {
    borderColor: colors.statusDebit,
    backgroundColor: colors.statusDebit,
  },
  errorText: {
    ...typography.bodySmall,
    color: colors.statusDebit,
    marginBottom: spacing.lg,
  },
  keypad: {
    width: '80%',
    maxWidth: 320,
    marginBottom: spacing.xxl,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginVertical: spacing.sm,
  },
  key: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 26,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  bioButton: {
    marginTop: spacing.md,
    width: '80%',
  },
});
