import React, { useState, useEffect } from 'react';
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
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ContactRound, UserPlus, Search, CheckCircle2, X, Smartphone } from 'lucide-react-native';
import { useAuth } from '../../../auth/auth-context';
import { getLocalCustomers, saveLocalCustomer } from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { Customer } from '@tally-lake/contracts';
import {
  normalizeIndianPhoneNumber,
  requestContactsPermission,
  getDeviceContacts,
  pickDeviceContact,
  isContactsAvailable,
  getDemoContacts,
  DeviceContact,
} from '../../../services/contacts';
import { validateCustomerForm } from '../../../utils/validation';
import { generateUUID } from '../../../utils/uuid';

export default function CreateCustomerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ parentId?: string }>();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  // Mode: manual form vs contacts picker
  const [mode, setMode] = useState<'manual' | 'contacts'>('manual');

  // Form Fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  const [balanceType, setBalanceType] = useState<'YOU_GAVE' | 'YOU_GOT'>('YOU_GAVE');
  const [parentCustomerId, setParentCustomerId] = useState<string | null>(params.parentId || null);

  // Field Errors
  const [errors, setErrors] = useState<{
    name?: string;
    phone?: string;
    openingBalance?: string;
    form?: string;
  }>({});

  // Contact Selection Feedback
  const [importedContact, setImportedContact] = useState<string | null>(null);

  // Device Contacts State
  const [contacts, setContacts] = useState<DeviceContact[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactsPermissionDenied, setContactsPermissionDenied] = useState(false);

  const [eligibleParents, setEligibleParents] = useState<Customer[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadEligibleParents() {
      const all = await getLocalCustomers(businessId);
      // Only top-level customers (parentCustomerId === null) can be parents
      const parents = all.filter((c) => !c.parentCustomerId);
      setEligibleParents(parents);
    }
    loadEligibleParents();
  }, [businessId]);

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
    const validation = validateCustomerForm({
      name,
      phone,
      openingBalance,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSaving(true);
    try {
      const customerId = generateUUID();
      const now = new Date().toISOString();

      const customer: Customer = {
        id: customerId,
        businessId,
        name: name.trim(),
        phone: validation.normalizedPhone,
        address: address.trim() || null,
        email: null,
        notes: notes.trim() || null,
        parentCustomerId,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalCustomer(customer, validation.openingBalancePaise, balanceType);
      router.back();
    } catch {
      setErrors((prev) => ({ ...prev, form: 'Failed to save customer. Please try again.' }));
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
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{t('customers.addCustomer')}</Text>

        {/* Dual-Entry Segmented Switch */}
        <View style={styles.segmentedContainer}>
          <TouchableOpacity
            style={[styles.segmentBtn, mode === 'manual' && styles.segmentBtnActive]}
            onPress={() => setMode('manual')}
          >
            <UserPlus
              size={16}
              color={mode === 'manual' ? colors.brandPrimary : colors.textSecondary}
            />
            <Text style={[styles.segmentText, mode === 'manual' && styles.segmentTextActive]}>
              Manual Entry
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentBtn, mode === 'contacts' && styles.segmentBtnActive]}
            onPress={handleSwitchToContacts}
          >
            <ContactRound
              size={16}
              color={mode === 'contacts' ? colors.brandPrimary : colors.textSecondary}
            />
            <Text style={[styles.segmentText, mode === 'contacts' && styles.segmentTextActive]}>
              Device Contacts
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {mode === 'contacts' ? (
        <View style={styles.contactsView}>
          <View style={styles.contactsTopActions}>
            <TouchableOpacity style={styles.systemPickerBtn} onPress={handlePickSystemContact}>
              <Smartphone size={16} color={colors.brandPrimary} />
              <Text style={styles.systemPickerText}>Open System Contact Picker</Text>
            </TouchableOpacity>

            <View style={styles.searchBox}>
              <Search size={18} color={colors.textSecondary} style={{ marginRight: spacing.sm }} />
              <Input
                placeholder="Search device contacts..."
                value={contactSearch}
                onChangeText={setContactSearch}
                containerStyle={{ flex: 1, marginBottom: 0 }}
              />
            </View>
          </View>

          {loadingContacts ? (
            <View style={styles.centerContainer}>
              <ActivityIndicator color={colors.brandPrimary} size="large" />
              <Text style={styles.loadingText}>Loading device contacts...</Text>
            </View>
          ) : !isContactsAvailable() && contacts.length === 0 ? (
            <Card style={styles.centerCard}>
              <Text style={styles.deniedTitle}>Development Build Needed</Text>
              <Text style={styles.deniedDesc}>
                Device contacts native module (expo-contacts) is not included in this development
                APK build. A new EAS build is required to read hardware contacts.
              </Text>
              <Button
                title="Load Demo Contacts"
                onPress={handleLoadDemoContacts}
                variant="brand"
                style={{ marginTop: spacing.md }}
              />
            </Card>
          ) : contactsPermissionDenied ? (
            <Card style={styles.centerCard}>
              <Text style={styles.deniedTitle}>Contacts Permission Needed</Text>
              <Text style={styles.deniedDesc}>
                Allow access to your device contacts to easily import names and phone numbers.
              </Text>
              <Button title="Grant Contacts Access" onPress={loadContacts} variant="brand" />
            </Card>
          ) : filteredContacts.length === 0 ? (
            <View style={styles.centerContainer}>
              <Text style={styles.emptyText}>No contacts found.</Text>
            </View>
          ) : (
            <FlatList
              data={filteredContacts}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: spacing.lg }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.contactItem}
                  onPress={() => handleSelectContact(item)}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {(item.name.charAt(0) || '?').toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: spacing.md }}>
                    <Text style={styles.contactName}>{item.name}</Text>
                    {item.phoneNumber ? (
                      <Text style={styles.contactPhone}>{item.phoneNumber}</Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.xl },
          ]}
        >
          {importedContact ? (
            <View style={styles.importedBanner}>
              <CheckCircle2 size={18} color={colors.statusCredit} />
              <Text style={styles.importedText}>Imported from: {importedContact}</Text>
              <TouchableOpacity onPress={() => setImportedContact(null)}>
                <X size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.dualEntryActionsRow}>
              <TouchableOpacity style={styles.quickPickBtn} onPress={handlePickSystemContact}>
                <Smartphone size={16} color={colors.brandPrimary} />
                <Text style={styles.quickPickText}>Pick Contact</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.browseContactsBtn} onPress={handleSwitchToContacts}>
                <ContactRound size={16} color={colors.textSecondary} />
                <Text style={styles.browseContactsText}>Browse All</Text>
              </TouchableOpacity>
            </View>
          )}

          <Card>
            <Input
              label={t('customers.name')}
              required
              placeholder="e.g. Balaji Hardware"
              value={name}
              onChangeText={(val) => {
                setName(val);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              error={errors.name}
            />

            <Input
              label={t('customers.phone')}
              placeholder="10-digit mobile number"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={(val) => {
                setPhone(val);
                if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
              }}
              error={errors.phone}
              helperText="Format: 9876543210 or +91 98765 43210"
            />

            <Input
              label={t('customers.address')}
              placeholder="e.g. Market Yard, Vijayawada"
              value={address}
              onChangeText={setAddress}
            />

            <Input
              label={`${t('customers.openingBalance')} (₹)`}
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={openingBalance}
              onChangeText={(val) => {
                setOpeningBalance(val);
                if (errors.openingBalance)
                  setErrors((prev) => ({ ...prev, openingBalance: undefined }));
              }}
              error={errors.openingBalance}
            />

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
                    {t('customers.iWillGet')}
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
                    {t('customers.iWillGive')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Hierarchy assignment */}
            <Text style={styles.label}>{t('customers.selectParent')}</Text>
            <TouchableOpacity
              onPress={() => setParentCustomerId(null)}
              style={[
                styles.parentOption,
                parentCustomerId === null && styles.parentOptionSelected,
              ]}
            >
              <Text
                style={[styles.parentText, parentCustomerId === null && styles.parentTextSelected]}
              >
                🔘 {t('customers.noneIndependent')}
              </Text>
            </TouchableOpacity>

            {eligibleParents.map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => setParentCustomerId(p.id)}
                style={[
                  styles.parentOption,
                  parentCustomerId === p.id && styles.parentOptionSelected,
                ]}
              >
                <Text
                  style={[
                    styles.parentText,
                    parentCustomerId === p.id && styles.parentTextSelected,
                  ]}
                >
                  🏢 Branch under: {p.name}
                </Text>
              </TouchableOpacity>
            ))}
          </Card>

          {errors.form ? <Text style={styles.formErrorText}>{errors.form}</Text> : null}

          <Button
            title={t('common.save')}
            variant="brand"
            onPress={handleSave}
            loading={saving}
            style={styles.saveBtn}
          />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    marginBottom: spacing.xs,
  },
  backText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    fontWeight: '600',
  },
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  segmentedContainer: {
    flexDirection: 'row',
    backgroundColor: colors.bgSecondary,
    borderRadius: radii.md,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
  },
  segmentBtnActive: {
    backgroundColor: colors.bgPrimary,
  },
  segmentText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginLeft: spacing.xs,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: colors.brandPrimary,
    fontWeight: '700',
  },
  scroll: {
    padding: spacing.lg,
  },
  contactsView: {
    flex: 1,
  },
  contactsTopActions: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.bgPrimary,
  },
  systemPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandSoft,
    borderColor: colors.brandPrimary,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  systemPickerText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.brandPrimary,
    marginLeft: spacing.xs,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: spacing.xs,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  centerCard: {
    margin: spacing.lg,
    padding: spacing.xl,
    alignItems: 'center',
  },
  deniedTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  deniedDesc: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  loadingText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: spacing.md,
  },
  emptyText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
    padding: spacing.md,
    borderRadius: radii.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  contactName: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  contactPhone: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  dualEntryActionsRow: {
    flexDirection: 'row',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  quickPickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  quickPickText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: colors.brandPrimary,
    marginLeft: spacing.xs,
  },
  browseContactsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgPrimary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  browseContactsText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginLeft: spacing.xs,
  },
  importedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.statusCreditSoft,
    borderColor: colors.statusCredit,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  importedText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.statusCreditDark,
    flex: 1,
    marginLeft: spacing.sm,
  },
  label: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
    marginTop: spacing.sm,
  },
  toggleRow: {
    flexDirection: 'row',
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    marginHorizontal: 2,
  },
  toggleText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'center',
  },
  parentOption: {
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginTop: spacing.xs,
    backgroundColor: colors.bgSecondary,
  },
  parentOptionSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandSoft,
  },
  parentText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textPrimary,
  },
  parentTextSelected: {
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  formErrorText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusDebit,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  saveBtn: {
    marginTop: spacing.md,
  },
});
