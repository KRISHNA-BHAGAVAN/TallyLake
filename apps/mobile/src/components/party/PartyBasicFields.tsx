import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Smartphone, ContactRound } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface PartyBasicFieldsProps {
  name: string;
  onNameChange: (val: string) => void;
  phone: string;
  onPhoneChange: (val: string) => void;
  nameError?: string;
  phoneError?: string;
  onPickContact?: () => void;
  onBrowseContacts?: () => void;
}

export function PartyBasicFields({
  name,
  onNameChange,
  phone,
  onPhoneChange,
  nameError,
  phoneError,
  onPickContact,
  onBrowseContacts,
}: PartyBasicFieldsProps) {
  return (
    <View style={styles.container}>
      {/* Party Name Input */}
      <View style={styles.inputGroup}>
        <TextInput
          style={[styles.partyNameInput, nameError ? styles.inputError : null]}
          placeholder="Party name"
          placeholderTextColor={colors.textSecondary}
          value={name}
          onChangeText={onNameChange}
          autoFocus
          maxLength={200}
          testID="party-name-input"
        />
        {nameError ? <Text style={styles.errorText}>{nameError}</Text> : null}
      </View>

      {/* Mobile Number Row */}
      <View style={styles.phoneRow}>
        <View style={styles.flagBox}>
          <Text style={styles.flagEmoji}>🇮🇳</Text>
          <Text style={styles.countryCode}>+91</Text>
        </View>

        <View style={[styles.inputGroup, styles.flex1]}>
          <TextInput
            style={[styles.phoneInput, phoneError ? styles.inputError : null]}
            placeholder="Mobile Number"
            placeholderTextColor={colors.textSecondary}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={onPhoneChange}
            maxLength={14}
            testID="party-phone-input"
          />
          {phoneError ? <Text style={styles.errorText}>{phoneError}</Text> : null}
        </View>
      </View>

      {/* Quick Contacts Actions */}
      {(onPickContact || onBrowseContacts) && (
        <View style={styles.contactsRow}>
          {onPickContact && (
            <TouchableOpacity style={styles.contactBtn} onPress={onPickContact} activeOpacity={0.7}>
              <Smartphone size={15} color="#0D47A1" />
              <Text style={styles.contactBtnText}>Pick Contact</Text>
            </TouchableOpacity>
          )}
          {onBrowseContacts && (
            <TouchableOpacity style={styles.contactBtn} onPress={onBrowseContacts} activeOpacity={0.7}>
              <ContactRound size={15} color={colors.textSecondary} />
              <Text style={[styles.contactBtnText, { color: colors.textSecondary }]}>Browse Contacts</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.xs,
  },
  inputGroup: {
    marginBottom: spacing.sm,
  },
  partyNameInput: {
    borderWidth: 1.5,
    borderColor: '#0D47A1',
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    fontFamily: 'Segoe UI',
    backgroundColor: '#FFFFFF',
  },
  phoneRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  flagBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 13,
    backgroundColor: '#FFFFFF',
    gap: 6,
  },
  flagEmoji: {
    fontSize: 16,
  },
  countryCode: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  phoneInput: {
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
  flex1: {
    flex: 1,
  },
  contactsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  contactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  contactBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: '#0D47A1',
  },
});
