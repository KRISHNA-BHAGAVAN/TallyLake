import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { useAuth } from '../../../auth/auth-context';
import { saveLocalCustomer, saveLocalSupplier } from '../../../db/local-queries';
import { Button } from '../../../components/Button';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { pickDeviceContact, isContactsAvailable } from '../../../services/contacts';
import { generateUUID } from '../../../utils/uuid';
import {
  validatePartyForm,
  buildCustomerEntity,
  buildSupplierEntity,
  PartyAddressInput,
  PartyFormInput,
} from '../../../utils/party-validation';
import { PartyTypeSelector } from '../../../components/party/PartyTypeSelector';
import { PartyBasicFields } from '../../../components/party/PartyBasicFields';
import { PartyAddressFields } from '../../../components/party/PartyAddressFields';

export default function CreateCustomerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ parentId?: string; type?: string }>();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  // Form State
  const [partyType, setPartyType] = useState<'CUSTOMER' | 'SUPPLIER'>(
    params.type?.toUpperCase() === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER'
  );
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  const [balanceType, setBalanceType] = useState<'YOU_GAVE' | 'YOU_GOT'>('YOU_GAVE');
  const [isAddressExpanded, setIsAddressExpanded] = useState(false);
  const [addressValues, setAddressValues] = useState<PartyAddressInput>({
    shippingSameAsBilling: true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const handleAddressChange = <K extends keyof PartyAddressInput>(
    field: K,
    val: PartyAddressInput[K]
  ) => {
    setAddressValues((prev) => ({ ...prev, [field]: val }));
    if (errors[field as string]) {
      setErrors(({ [field as string]: _, ...rest }) => rest);
    }
  };

  const handlePickContact = async () => {
    if (!isContactsAvailable()) {
      Alert.alert('Contacts Unavailable', 'Device contacts is only available on native builds.');
      return;
    }
    try {
      const contact = await pickDeviceContact();
      if (contact) {
        setName(contact.name);
        if (contact.phoneNumber) setPhone(contact.phoneNumber);
      }
    } catch {}
  };

  const handleSave = async () => {
    const input: PartyFormInput = {
      partyType,
      name,
      phone,
      openingBalance,
      isAddressExpanded,
      ...addressValues,
    };

    const validation = validatePartyForm(input);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSaving(true);
    try {
      const partyId = generateUUID();
      const now = new Date().toISOString();

      if (partyType === 'CUSTOMER') {
        const customer = buildCustomerEntity(
          partyId,
          businessId,
          name,
          validation,
          addressValues,
          isAddressExpanded,
          params.parentId
        );
        await saveLocalCustomer(customer, validation.openingBalancePaise, balanceType);
      } else {
        const supplier = buildSupplierEntity(
          partyId,
          businessId,
          name,
          balanceType,
          validation,
          addressValues,
          isAddressExpanded
        );
        await saveLocalSupplier(supplier, validation.openingBalancePaise, balanceType);
      }

      router.back();
    } catch (err) {
      console.error('Failed to save party:', err);
      setErrors((prev) => ({ ...prev, form: 'Failed to save party. Please try again.' }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Top Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backTouch} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <ArrowLeft size={22} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {partyType === 'CUSTOMER' ? 'Add Customer' : 'Add Supplier'}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, 20) + 70 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Party Name & Mobile */}
        <PartyBasicFields
          name={name}
          onNameChange={(val) => {
            setName(val);
            if (errors.name) setErrors(({ name: _, ...r }) => r);
          }}
          phone={phone}
          onPhoneChange={(val) => {
            setPhone(val);
            if (errors.phone) setErrors(({ phone: _, ...r }) => r);
          }}
          nameError={errors.name}
          phoneError={errors.phone}
          onPickContact={handlePickContact}
        />

        {/* Who are they? Radio Buttons */}
        <PartyTypeSelector partyType={partyType} onChange={setPartyType} />

        {/* Clickable Line & Optional Address Fields */}
        <PartyAddressFields
          isExpanded={isAddressExpanded}
          onToggleExpand={() => setIsAddressExpanded((prev) => !prev)}
          values={addressValues}
          onChange={handleAddressChange}
          errors={errors}
        />

        {/* Optional Opening Balance Toggle */}
        {openingBalance ? (
          <View style={styles.toggleRow}>
            <TouchableOpacity
              onPress={() => setBalanceType('YOU_GAVE')}
              style={[
                styles.toggleBtn,
                balanceType === 'YOU_GAVE' && {
                  backgroundColor: colors.statusDebitSoft,
                  borderColor: colors.statusDebit,
                },
              ]}
            >
              <Text
                style={[
                  styles.toggleText,
                  balanceType === 'YOU_GAVE' && { color: colors.statusDebit },
                ]}
              >
                You Will Get
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setBalanceType('YOU_GOT')}
              style={[
                styles.toggleBtn,
                balanceType === 'YOU_GOT' && {
                  backgroundColor: colors.statusCreditSoft,
                  borderColor: colors.statusCredit,
                },
              ]}
            >
              <Text
                style={[
                  styles.toggleText,
                  balanceType === 'YOU_GOT' && { color: colors.statusCredit },
                ]}
              >
                You Will Give
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {errors.form ? <Text style={styles.formErrorText}>{errors.form}</Text> : null}
      </ScrollView>

      {/* Sticky Bottom Save Button */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Button
          title={saving ? 'SAVING...' : 'CONTINUE'}
          onPress={handleSave}
          loading={saving}
          style={styles.saveBtn}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  backTouch: { marginRight: spacing.md },
  headerTitle: { fontFamily: 'Segoe UI', fontSize: 18, fontWeight: '700', color: '#111827' },
  scroll: { padding: spacing.lg },
  toggleRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  toggleBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: { fontFamily: 'Segoe UI', fontSize: 13, fontWeight: '700', color: '#4B5563' },
  formErrorText: {
    color: colors.statusDebit,
    fontFamily: 'Segoe UI',
    fontSize: 13,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  saveBtn: { backgroundColor: '#0D47A1', borderRadius: radii.md, height: 48 },
});
