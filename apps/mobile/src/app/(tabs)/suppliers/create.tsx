import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ContactRound,
  UserPlus,
  Search,
  CheckCircle2,
  X,
  Smartphone,
} from 'lucide-react-native';
import { useAuth } from '../../../auth/auth-context';
import { saveLocalSupplier } from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { Supplier } from '@tally-lake/contracts';
import {
  normalizeIndianPhoneNumber,
  requestContactsPermission,
  getDeviceContacts,
  pickDeviceContact,
  isContactsAvailable,
  getDemoContacts,
  DeviceContact,
} from '../../../services/contacts';
import { validateSupplierForm } from '../../../utils/validation';
import { generateUUID } from '../../../utils/uuid';

export default function CreateSupplierScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  // Mode: manual form vs contacts picker
  const [mode, setMode] = useState<'manual' | 'contacts'>('manual');

  // Form Fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [notes, setNotes] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  // Suppliers default to 'YOU_GOT' ("I will give" / payable)
  const [balanceType, setBalanceType] = useState<'YOU_GAVE' | 'YOU_GOT'>('YOU_GOT');

  // Field Errors
  const [errors, setErrors] = useState<{
    name?: string;
    phone?: string;
    openingBalance?: string;
    gstin?: string;
    form?: string;
  }>({});

  // Contact Selection Feedback
  const [importedContact, setImportedContact] = useState<string | null>(null);

  // Device Contacts State
  const [contacts, setContacts] = useState<DeviceContact[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactsPermissionDenied, setContactsPermissionDenied] = useState(false);

  const [saving, setSaving] = useState(false);

  const loadContacts = async () => {
    setLoadingContacts(true);
    if (!isContactsAvailable()) {
      setContactsPermissionDenied(false);
      setLoadingContacts(false);
      return;
    }
    const granted = await requestContactsPermission();
    if (!granted) {
      setContactsPermissionDenied(true);
      setLoadingContacts(false);
      return;
    }
    setContactsPermissionDenied(false);
    const list = await getDeviceContacts();
    setContacts(list);
    setLoadingContacts(false);
  };

  const handleLoadDemoContacts = () => {
    setContacts(getDemoContacts());
  };

  const handleSwitchToContacts = () => {
    setMode('contacts');
    loadContacts();
  };

  const handlePickSystemContact = async () => {
    if (!isContactsAvailable()) {
      Alert.alert(
        'Development Build Needed',
        'Device contacts requires a development build with expo-contacts compiled in. You can use Demo Contacts or Manual Entry below.',
        [
          { text: 'Load Demo Contacts', onPress: handleLoadDemoContacts },
          { text: 'OK', style: 'cancel' },
        ]
      );
      return;
    }
    try {
      const contact = await pickDeviceContact();
      if (contact) {
        setName(contact.name);
        if (contact.phoneNumber) {
          const norm = normalizeIndianPhoneNumber(contact.phoneNumber);
          setPhone(norm.valid && norm.normalized ? norm.normalized : contact.phoneNumber);
          if (!norm.valid) {
            setErrors((prev) => ({ ...prev, phone: norm.error || 'Invalid Indian phone number' }));
          } else {
            setErrors((prev) => {
              const next = { ...prev };
              delete next.phone;
              return next;
            });
          }
        }
        setImportedContact(contact.name);
        setMode('manual');
      }
    } catch {
      setErrors((prev) => ({ ...prev, form: 'Could not access device contacts.' }));
    }
  };

  const handleSelectContact = (c: DeviceContact) => {
    setName(c.name);
    if (c.phoneNumber) {
      const norm = normalizeIndianPhoneNumber(c.phoneNumber);
      setPhone(norm.valid && norm.normalized ? norm.normalized : c.phoneNumber);
      if (!norm.valid) {
        setErrors((prev) => ({ ...prev, phone: norm.error || 'Invalid Indian phone number' }));
      } else {
        setErrors((prev) => {
          const next = { ...prev };
          delete next.phone;
          return next;
        });
      }
    } else {
      setPhone('');
    }
    setImportedContact(c.name);
    setMode('manual');
  };

  const handleSave = async () => {
    const validation = validateSupplierForm({
      name,
      phone,
      openingBalance,
      gstin,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSaving(true);
    try {
      const supplierId = generateUUID();
      const now = new Date().toISOString();

      const supplier: Supplier = {
        id: supplierId,
        businessId,
        name: name.trim(),
        phone: validation.normalizedPhone,
        address: address.trim() || null,
        email: null,
        gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
        notes: notes.trim() || null,
        openingBalanceMinor: validation.openingBalancePaise,
        openingBalanceType: balanceType,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalSupplier(supplier, validation.openingBalancePaise, balanceType);
      router.back();
    } catch {
      setErrors((prev) => ({ ...prev, form: 'Failed to save supplier. Please try again.' }));
    } finally {
      setSaving(false);
    }
  };

  const filteredContacts = contacts.filter(
    (c) =>
      c.name.toLowerCase().includes(contactSearch.toLowerCase()) ||
      (c.phoneNumber && c.phoneNumber.includes(contactSearch))
  );

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="supplier-create-back-btn"
        >
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.title}>Add New Supplier</Text>
        <View style={{ width: 22 }} />
      </View>

      {/* Entry Mode Switcher */}
      <View style={styles.modeSwitchContainer}>
        <TouchableOpacity
          style={[styles.modeTab, mode === 'manual' && styles.activeModeTab]}
          onPress={() => setMode('manual')}
          activeOpacity={0.8}
          testID="supplier-mode-manual"
        >
          <UserPlus
            size={16}
            color={mode === 'manual' ? colors.brandPrimary : colors.textSecondary}
            strokeWidth={2}
          />
          <Text style={[styles.modeTabText, mode === 'manual' && styles.activeModeTabText]}>
            Manual Entry
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.modeTab, mode === 'contacts' && styles.activeModeTab]}
          onPress={handleSwitchToContacts}
          activeOpacity={0.8}
          testID="supplier-mode-contacts"
        >
          <ContactRound
            size={16}
            color={mode === 'contacts' ? colors.brandPrimary : colors.textSecondary}
            strokeWidth={2}
          />
          <Text style={[styles.modeTabText, mode === 'contacts' && styles.activeModeTabText]}>
            Device Contacts
          </Text>
        </TouchableOpacity>
      </View>

      {mode === 'contacts' ? (
        <View style={styles.contactsContainer}>
          <TouchableOpacity
            style={styles.systemPickerBtn}
            onPress={handlePickSystemContact}
            activeOpacity={0.8}
            testID="supplier-pick-system-contact-btn"
          >
            <Smartphone size={20} color={colors.brandPrimary} strokeWidth={2} />
            <Text style={styles.systemPickerBtnText}>Open System Contact Picker</Text>
          </TouchableOpacity>

          <View style={styles.contactSearchBox}>
            <Search size={18} color={colors.textMuted} strokeWidth={2} style={styles.searchIcon} />
            <Input
              placeholder="Search phone contacts..."
              value={contactSearch}
              onChangeText={setContactSearch}
              containerStyle={{ flex: 1, marginBottom: 0 }}
              testID="supplier-contact-search-input"
            />
          </View>

          {loadingContacts ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={colors.brandPrimary} />
              <Text style={styles.loadingText}>Reading contacts...</Text>
            </View>
          ) : !isContactsAvailable() && contacts.length === 0 ? (
            <View style={styles.permissionBox}>
              <Text style={styles.permissionTitle}>Development Build Needed</Text>
              <Text style={styles.permissionText}>
                Device contacts native module (expo-contacts) is not included in this development
                APK build. A new EAS build is required to read hardware contacts.
              </Text>
              <Button
                title="Load Demo Contacts"
                onPress={handleLoadDemoContacts}
                style={{ marginTop: spacing.md }}
              />
            </View>
          ) : contactsPermissionDenied ? (
            <View style={styles.permissionBox}>
              <Text style={styles.permissionTitle}>Contacts Permission Required</Text>
              <Text style={styles.permissionText}>
                Please allow contacts access to pick your suppliers directly from your phone.
              </Text>
              <Button
                title="Grant Permission"
                onPress={loadContacts}
                style={{ marginTop: spacing.md }}
              />
            </View>
          ) : (
            <FlatList
              data={filteredContacts}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.contactRow}
                  onPress={() => handleSelectContact(item)}
                  activeOpacity={0.7}
                  testID={`supplier-contact-item-${item.id}`}
                >
                  <View style={styles.contactAvatar}>
                    <Text style={styles.contactAvatarText}>
                      {item.name
                        .split(' ')
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join('')
                        .toUpperCase() || 'S'}
                    </Text>
                  </View>
                  <View style={styles.contactInfo}>
                    <Text style={styles.contactName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.phoneNumber && (
                      <Text style={styles.contactPhone}>{item.phoneNumber}</Text>
                    )}
                  </View>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <View style={styles.emptyContacts}>
                  <Text style={styles.emptyContactsText}>No contacts matching query.</Text>
                </View>
              }
            />
          )}
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
          keyboardShouldPersistTaps="handled"
        >
          {errors.form ? (
            <View style={styles.formErrorBanner}>
              <Text style={styles.formErrorText}>{errors.form}</Text>
            </View>
          ) : null}

          {importedContact && (
            <View style={styles.importedBadge}>
              <CheckCircle2 size={16} color={colors.statusCredit} strokeWidth={2} />
              <Text style={styles.importedBadgeText}>Contact imported: {importedContact}</Text>
              <TouchableOpacity onPress={() => setImportedContact(null)}>
                <X size={16} color={colors.textSecondary} strokeWidth={2} />
              </TouchableOpacity>
            </View>
          )}

          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Supplier Details</Text>

            <Input
              label="Supplier / Vendor Name *"
              placeholder="e.g. Acme Supplies, Akhilesh"
              value={name}
              onChangeText={(text) => {
                setName(text);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              error={errors.name}
              testID="supplier-name-input"
            />

            <Input
              label="Mobile Number (Optional)"
              placeholder="10-digit mobile number"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={(text) => {
                setPhone(text);
                if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
              }}
              error={errors.phone}
              testID="supplier-phone-input"
            />

            <Input
              label="Address (Optional)"
              placeholder="Supplier warehouse or store address"
              value={address}
              onChangeText={setAddress}
              testID="supplier-address-input"
            />

            <Input
              label="GSTIN (Optional)"
              placeholder="15-character GST number"
              autoCapitalize="characters"
              maxLength={15}
              value={gstin}
              onChangeText={(text) => {
                setGstin(text.toUpperCase());
                if (errors.gstin) setErrors((prev) => ({ ...prev, gstin: undefined }));
              }}
              error={errors.gstin}
              testID="supplier-gstin-input"
            />

            <Input
              label="Notes (Optional)"
              placeholder="e.g. Wholesale terms, payment cycle"
              value={notes}
              onChangeText={setNotes}
              testID="supplier-notes-input"
            />
          </Card>

          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Opening Balance</Text>
            <Text style={styles.sectionSubtitle}>
              Does this supplier already have an existing balance with you?
            </Text>

            <Input
              label="Opening Balance (₹)"
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={openingBalance}
              onChangeText={(text) => {
                setOpeningBalance(text);
                if (errors.openingBalance)
                  setErrors((prev) => ({ ...prev, openingBalance: undefined }));
              }}
              error={errors.openingBalance}
              testID="supplier-opening-balance-input"
            />

            <View style={styles.balanceTypeContainer}>
              <TouchableOpacity
                style={[
                  styles.balanceTypeBtn,
                  balanceType === 'YOU_GOT' && styles.balanceTypeBtnGaveActive,
                ]}
                onPress={() => setBalanceType('YOU_GOT')}
                activeOpacity={0.8}
                testID="supplier-balance-you-got-btn"
              >
                <Text
                  style={[
                    styles.balanceTypeBtnText,
                    balanceType === 'YOU_GOT' && styles.balanceTypeBtnTextActive,
                  ]}
                >
                  I will give (Payable)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.balanceTypeBtn,
                  balanceType === 'YOU_GAVE' && styles.balanceTypeBtnGotActive,
                ]}
                onPress={() => setBalanceType('YOU_GAVE')}
                activeOpacity={0.8}
                testID="supplier-balance-you-gave-btn"
              >
                <Text
                  style={[
                    styles.balanceTypeBtnText,
                    balanceType === 'YOU_GAVE' && styles.balanceTypeBtnTextActive,
                  ]}
                >
                  I will get (Advance)
                </Text>
              </TouchableOpacity>
            </View>
          </Card>

          <View style={styles.actions}>
            <Button
              title="Save Supplier"
              onPress={handleSave}
              loading={saving}
              style={styles.saveBtn}
              testID="supplier-save-btn"
            />
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    padding: spacing.xs,
  },
  title: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  modeSwitchContainer: {
    flexDirection: 'row',
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: radii.md,
    gap: spacing.xs,
  },
  activeModeTab: {
    backgroundColor: colors.brandSoft,
  },
  modeTabText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  activeModeTabText: {
    color: colors.brandPrimary,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
  },
  formErrorBanner: {
    backgroundColor: colors.statusDebitSoft,
    padding: spacing.md,
    borderRadius: radii.md,
    marginBottom: spacing.md,
  },
  formErrorText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.statusDebit,
    fontWeight: '600',
  },
  importedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.statusCreditSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  importedBadgeText: {
    flex: 1,
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusCredit,
    fontWeight: '600',
  },
  sectionCard: {
    marginBottom: spacing.lg,
    padding: spacing.md,
  },
  sectionTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  sectionSubtitle: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  balanceTypeContainer: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  balanceTypeBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgPrimary,
    alignItems: 'center',
  },
  balanceTypeBtnGaveActive: {
    backgroundColor: colors.statusDebit,
    borderColor: colors.statusDebit,
  },
  balanceTypeBtnGotActive: {
    backgroundColor: colors.statusCredit,
    borderColor: colors.statusCredit,
  },
  balanceTypeBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  balanceTypeBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  actions: {
    marginTop: spacing.md,
  },
  saveBtn: {
    width: '100%',
  },
  contactsContainer: {
    flex: 1,
    padding: spacing.lg,
  },
  systemPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    backgroundColor: colors.brandSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  systemPickerBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  contactSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  searchIcon: {
    position: 'absolute',
    left: spacing.md,
    zIndex: 1,
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: spacing.sm,
  },
  loadingText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
  },
  permissionBox: {
    backgroundColor: colors.bgPrimary,
    padding: spacing.xl,
    borderRadius: radii.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  permissionTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  permissionText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  contactAvatar: {
    width: 38,
    height: 38,
    borderRadius: radii.full,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  contactAvatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  contactPhone: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  emptyContacts: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyContactsText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textMuted,
  },
});
