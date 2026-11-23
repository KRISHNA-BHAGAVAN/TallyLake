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
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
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

export default function CreateSupplierScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  // Form State - Default to SUPPLIER
  const [partyType, setPartyType] = useState<'CUSTOMER' | 'SUPPLIER'>('SUPPLIER');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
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
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field as string];
        return next;
      });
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
    } catch {
      // Ignored
    }
  };

  const handleSave = async () => {
    const input: PartyFormInput = {
      partyType,
      name,
      phone,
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

      if (partyType === 'SUPPLIER') {
        const supplier = buildSupplierEntity(
          partyId,
          businessId,
          name,
          'YOU_GOT',
          validation,
          addressValues,
          isAddressExpanded
        );
        await saveLocalSupplier(supplier);
      } else {
        const customer = buildCustomerEntity(
          partyId,
          businessId,
          name,
          validation,
          addressValues,
          isAddressExpanded
        );
        await saveLocalCustomer(customer);
      }

      router.back();
    } catch (err) {
      console.error('Failed to save supplier:', err);
      setErrors((prev) => ({ ...prev, form: 'Failed to save supplier. Please try again.' }));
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
          {partyType === 'SUPPLIER' ? 'Add Supplier' : 'Add Customer'}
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
            if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
          }}
          phone={phone}
          onPhoneChange={(val) => {
            setPhone(val);
            if (errors.phone) setErrors((prev) => ({ ...prev, phone: '' }));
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
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  backTouch: {
    marginRight: spacing.md,
  },
  headerTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  scroll: {
    padding: spacing.lg,
  },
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
  saveBtn: {
    backgroundColor: '#0D47A1',
    borderRadius: radii.md,
    height: 48,
  },
});
