import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface PartyTypeSelectorProps {
  partyType: 'CUSTOMER' | 'SUPPLIER';
  onChange: (type: 'CUSTOMER' | 'SUPPLIER') => void;
}

export function PartyTypeSelector({ partyType, onChange }: PartyTypeSelectorProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Who are they?</Text>
      <View style={styles.optionsRow}>
        {/* Customer Option */}
        <TouchableOpacity
          style={styles.radioOption}
          activeOpacity={0.7}
          onPress={() => onChange('CUSTOMER')}
          testID="party-type-customer"
        >
          <View style={[styles.radioOuter, partyType === 'CUSTOMER' && styles.radioOuterSelected]}>
            {partyType === 'CUSTOMER' && <View style={styles.radioInner} />}
          </View>
          <Text style={[styles.optionText, partyType === 'CUSTOMER' && styles.optionTextSelected]}>
            Customer
          </Text>
        </TouchableOpacity>

        {/* Supplier Option */}
        <TouchableOpacity
          style={styles.radioOption}
          activeOpacity={0.7}
          onPress={() => onChange('SUPPLIER')}
          testID="party-type-supplier"
        >
          <View style={[styles.radioOuter, partyType === 'SUPPLIER' && styles.radioOuterSelected]}>
            {partyType === 'SUPPLIER' && <View style={styles.radioInner} />}
          </View>
          <Text style={[styles.optionText, partyType === 'SUPPLIER' && styles.optionTextSelected]}>
            Supplier
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.md,
    gap: spacing.lg,
  },
  label: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  radioOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#0D47A1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: '#0D47A1',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#0D47A1',
  },
  optionText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: '#4B5563',
    fontWeight: '500',
  },
  optionTextSelected: {
    color: '#111827',
    fontWeight: '700',
  },
});
