import React from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { colors, radii, spacing } from '../../theme/tokens';
import { PartyAddressInput } from '../../utils/party-validation';

interface PartyShippingAddressFieldsProps {
  values: PartyAddressInput;
  onChange: <K extends keyof PartyAddressInput>(field: K, val: PartyAddressInput[K]) => void;
  errors?: Record<string, string>;
}

export function PartyShippingAddressFields({
  values,
  onChange,
  errors = {},
}: PartyShippingAddressFieldsProps) {
  return (
    <View style={styles.shippingSection}>
      <Text style={styles.subheading}>Shipping address</Text>

      {/* Shipping Flat / Building Number */}
      <View style={styles.inputGroup}>
        <TextInput
          style={[styles.inputBox, errors.shippingFlatBuilding ? styles.inputError : null]}
          placeholder="Shipping Flat / Building Number"
          placeholderTextColor={colors.textSecondary}
          value={values.shippingFlatBuilding || ''}
          onChangeText={(val) => onChange('shippingFlatBuilding', val)}
          maxLength={200}
        />
        {errors.shippingFlatBuilding ? (
          <Text style={styles.errorText}>{errors.shippingFlatBuilding}</Text>
        ) : null}
      </View>

      {/* Shipping Area / Locality */}
      <View style={styles.inputGroup}>
        <TextInput
          style={[styles.inputBox, errors.shippingAreaLocality ? styles.inputError : null]}
          placeholder="Shipping Area / Locality"
          placeholderTextColor={colors.textSecondary}
          value={values.shippingAreaLocality || ''}
          onChangeText={(val) => onChange('shippingAreaLocality', val)}
          maxLength={200}
        />
        {errors.shippingAreaLocality ? (
          <Text style={styles.errorText}>{errors.shippingAreaLocality}</Text>
        ) : null}
      </View>

      {/* Shipping Pincode */}
      <View style={styles.inputGroup}>
        <TextInput
          style={[styles.inputBox, errors.shippingPincode ? styles.inputError : null]}
          placeholder="Shipping Pincode"
          placeholderTextColor={colors.textSecondary}
          value={values.shippingPincode || ''}
          onChangeText={(val) => onChange('shippingPincode', val)}
          keyboardType="number-pad"
          maxLength={6}
        />
        {errors.shippingPincode ? (
          <Text style={styles.errorText}>{errors.shippingPincode}</Text>
        ) : null}
      </View>

      {/* Shipping City & State Row */}
      <View style={styles.row}>
        <View style={[styles.inputGroup, styles.flex1]}>
          <TextInput
            style={[styles.inputBox, errors.shippingCity ? styles.inputError : null]}
            placeholder="Shipping City"
            placeholderTextColor={colors.textSecondary}
            value={values.shippingCity || ''}
            onChangeText={(val) => onChange('shippingCity', val)}
            maxLength={100}
          />
          {errors.shippingCity ? (
            <Text style={styles.errorText}>{errors.shippingCity}</Text>
          ) : null}
        </View>

        <View style={[styles.inputGroup, styles.flex1]}>
          <TextInput
            style={[styles.inputBox, errors.shippingState ? styles.inputError : null]}
            placeholder="Shipping State"
            placeholderTextColor={colors.textSecondary}
            value={values.shippingState || ''}
            onChangeText={(val) => onChange('shippingState', val)}
            maxLength={100}
          />
          {errors.shippingState ? (
            <Text style={styles.errorText}>{errors.shippingState}</Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shippingSection: {
    marginTop: spacing.xs,
  },
  subheading: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
    marginVertical: spacing.xs,
  },
  inputGroup: {
    marginBottom: spacing.sm,
  },
  inputBox: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
    fontFamily: 'Segoe UI',
    backgroundColor: '#FFFFFF',
  },
  inputError: {
    borderColor: colors.statusDebit,
    backgroundColor: colors.statusDebitSoft,
  },
  errorText: {
    color: colors.statusDebit,
    fontSize: 12,
    fontFamily: 'Segoe UI',
    marginTop: 3,
    marginLeft: 2,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flex1: {
    flex: 1,
  },
});
