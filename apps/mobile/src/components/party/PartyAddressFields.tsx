import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Plus, Minus, Check } from 'lucide-react-native';
import { colors, radii, spacing } from '../../theme/tokens';
import { PartyAddressInput } from '../../utils/party-validation';
import { PartyShippingAddressFields } from './PartyShippingAddressFields';

interface PartyAddressFieldsProps {
  isExpanded: boolean;
  onToggleExpand: () => void;
  values: PartyAddressInput;
  onChange: <K extends keyof PartyAddressInput>(field: K, val: PartyAddressInput[K]) => void;
  errors?: Record<string, string>;
}

export function PartyAddressFields({
  isExpanded,
  onToggleExpand,
  values,
  onChange,
  errors = {},
}: PartyAddressFieldsProps) {
  const isSame = values.shippingSameAsBilling !== false;

  return (
    <View style={styles.container}>
      {/* Clickable Line: - / + ADD GSTIN & ADDRESS (OPTIONAL) */}
      <TouchableOpacity
        style={styles.toggleLine}
        onPress={onToggleExpand}
        activeOpacity={0.7}
        testID="toggle-gstin-address-btn"
      >
        <View style={styles.iconCircle}>
          {isExpanded ? (
            <Minus size={13} color="#0D47A1" strokeWidth={2.5} />
          ) : (
            <Plus size={13} color="#0D47A1" strokeWidth={2.5} />
          )}
        </View>
        <Text style={styles.toggleLineText}>ADD GSTIN & ADDRESS (OPTIONAL)</Text>
      </TouchableOpacity>

      {/* Revealed Optional Fields */}
      {isExpanded && (
        <View style={styles.fieldsContainer}>
          {/* GSTIN Input */}
          <View style={styles.inputGroup}>
            <TextInput
              style={[styles.inputBox, errors.gstin ? styles.inputError : null]}
              placeholder="GSTIN"
              placeholderTextColor={colors.textSecondary}
              value={values.gstin || ''}
              onChangeText={(val) => onChange('gstin', val.toUpperCase())}
              autoCapitalize="characters"
              maxLength={15}
            />
            {errors.gstin ? <Text style={styles.errorText}>{errors.gstin}</Text> : null}
          </View>

          {/* Billing Address Subheading */}
          <Text style={styles.subheading}>Billing address</Text>

          {/* Flat / Building Number */}
          <View style={styles.inputGroup}>
            <TextInput
              style={[styles.inputBox, errors.flatBuilding ? styles.inputError : null]}
              placeholder="Flat / Building Number"
              placeholderTextColor={colors.textSecondary}
              value={values.flatBuilding || ''}
              onChangeText={(val) => onChange('flatBuilding', val)}
              maxLength={200}
            />
            {errors.flatBuilding ? <Text style={styles.errorText}>{errors.flatBuilding}</Text> : null}
          </View>

          {/* Area / Locality */}
          <View style={styles.inputGroup}>
            <TextInput
              style={[styles.inputBox, errors.areaLocality ? styles.inputError : null]}
              placeholder="Area / Locality"
              placeholderTextColor={colors.textSecondary}
              value={values.areaLocality || ''}
              onChangeText={(val) => onChange('areaLocality', val)}
              maxLength={200}
            />
            {errors.areaLocality ? <Text style={styles.errorText}>{errors.areaLocality}</Text> : null}
          </View>

          {/* Pincode */}
          <View style={styles.inputGroup}>
            <TextInput
              style={[styles.inputBox, errors.pincode ? styles.inputError : null]}
              placeholder="Pincode"
              placeholderTextColor={colors.textSecondary}
              value={values.pincode || ''}
              onChangeText={(val) => onChange('pincode', val)}
              keyboardType="number-pad"
              maxLength={6}
            />
            {errors.pincode ? <Text style={styles.errorText}>{errors.pincode}</Text> : null}
          </View>

          {/* City & State Row */}
          <View style={styles.row}>
            <View style={[styles.inputGroup, styles.flex1]}>
              <TextInput
                style={[styles.inputBox, errors.city ? styles.inputError : null]}
                placeholder="City"
                placeholderTextColor={colors.textSecondary}
                value={values.city || ''}
                onChangeText={(val) => onChange('city', val)}
                maxLength={100}
              />
              {errors.city ? <Text style={styles.errorText}>{errors.city}</Text> : null}
            </View>

            <View style={[styles.inputGroup, styles.flex1]}>
              <TextInput
                style={[styles.inputBox, errors.state ? styles.inputError : null]}
                placeholder="State"
                placeholderTextColor={colors.textSecondary}
                value={values.state || ''}
                onChangeText={(val) => onChange('state', val)}
                maxLength={100}
              />
              {errors.state ? <Text style={styles.errorText}>{errors.state}</Text> : null}
            </View>
          </View>

          {/* Shipping Address Same As Billing Checkbox */}
          <TouchableOpacity
            style={styles.checkboxRow}
            activeOpacity={0.8}
            onPress={() => onChange('shippingSameAsBilling', !isSame)}
            testID="shipping-same-as-billing-checkbox"
          >
            <View style={[styles.checkboxBox, isSame && styles.checkboxBoxChecked]}>
              {isSame && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
            </View>
            <Text style={styles.checkboxLabel}>Shipping address same as billing address?</Text>
          </TouchableOpacity>

          {/* Optional Shipping Address Form when unchecked */}
          {!isSame && (
            <PartyShippingAddressFields
              values={values}
              onChange={onChange}
              errors={errors}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: spacing.sm,
  },
  toggleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.sm,
  },
  iconCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#0D47A1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleLineText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: '#0D47A1',
    letterSpacing: 0.5,
  },
  fieldsContainer: {
    marginTop: spacing.sm,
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
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#9CA3AF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxBoxChecked: {
    backgroundColor: '#0D47A1',
    borderColor: '#0D47A1',
  },
  checkboxLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: '#374151',
    fontWeight: '500',
  },
});
