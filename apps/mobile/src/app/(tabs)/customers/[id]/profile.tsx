import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
  Modal,
  FlatList,
  Share,
  TextInput,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Camera,
  CreditCard,
  User,
  Phone,
  MapPin,
  FileText,
  ArrowLeftRight,
  MessageSquare,
  Languages,
  Link2,
  Trash2,
  ChevronRight,
  Check,
  X,
} from 'lucide-react-native';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type * as ImagePickerType from 'expo-image-picker';
import { useAuth } from '../../../../auth/auth-context';
import {
  getLocalCustomerById,
  deleteCustomer,
  updateCustomerProfile,
} from '../../../../db/local-queries';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { CustomerToSupplierModal } from '../../../../components/CustomerToSupplierModal';
import { Customer, formatStructuredAddress } from '@tally-lake/contracts';

const SUPPORTED_SMS_LANGUAGES = [
  { code: 'English', label: 'English' },
  { code: 'Telugu', label: 'తెలుగు (Telugu)' },
  { code: 'Hindi', label: 'हिन्दी (Hindi)' },
  { code: 'Tamil', label: 'தமிழ் (Tamil)' },
  { code: 'Kannada', label: 'ಕನ್ನಡ (Kannada)' },
  { code: 'Marathi', label: 'मराठी (Marathi)' },
  { code: 'Gujarati', label: 'ગુજરાતી (Gujarati)' },
  { code: 'Bengali', label: 'বাংলা (Bengali)' },
];

function getImagePicker(): typeof ImagePickerType | null {
  if (Platform.OS === 'web') return null;
  try {
    const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
    if (!isNode) {
      const native = requireOptionalNativeModule('ExponentImagePicker');
      if (!native) return null;
    }
    return require('expo-image-picker');
  } catch {
    return null;
  }
}

export default function CustomerProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [supplierModalVisible, setSupplierModalVisible] = useState(false);
  const [languageModalVisible, setLanguageModalVisible] = useState(false);

  // Edit modals state
  const [gstinModalVisible, setGstinModalVisible] = useState(false);
  const [gstinInput, setGstinInput] = useState('');
  const [gstinError, setGstinError] = useState('');

  const [nameModalVisible, setNameModalVisible] = useState(false);
  const [nameInput, setNameInput] = useState('');

  const [phoneModalVisible, setPhoneModalVisible] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');

  const loadCustomer = useCallback(async () => {
    if (!id) return;
    const cust = await getLocalCustomerById(id);
    setCustomer(cust);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadCustomer();
    }, [loadCustomer])
  );

  const handlePickPhoto = async () => {
    try {
      const picker = getImagePicker();
      if (!picker) {
        Alert.alert(
          'Camera / Gallery Required',
          'Setting a customer photo requires a dev build with expo-image-picker. The rest of your profile works completely offline!'
        );
        return;
      }
      const permission = await picker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Permission Denied',
          'Please allow photo gallery access to set customer photo.'
        );
        return;
      }
      const result = await picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets?.[0]?.uri && id) {
        const photoUri = result.assets[0].uri;
        await updateCustomerProfile(id, { photoUri });
        setCustomer((prev) => (prev ? { ...(prev as any), photoUri } : null));
      }
    } catch {
      Alert.alert('Error', 'Failed to pick photo.');
    }
  };

  const handleShareBusinessCard = async () => {
    try {
      const message = `📇 *Business Card*\n${business?.name || 'TallyLake'}\nPhone: ${business?.phone || ''}\nUPI: ${business?.upiId || ''}\nCustomer: ${customer?.name || ''}`;
      await Share.share({ message });
    } catch {
      Alert.alert('Error', 'Unable to share business card.');
    }
  };

  const handleSelectLanguage = async (langCode: string) => {
    if (!id) return;
    try {
      await updateCustomerProfile(id, { smsLanguage: langCode });
      setCustomer((prev) => (prev ? { ...(prev as any), smsLanguage: langCode } : null));
      setLanguageModalVisible(false);
    } catch {
      Alert.alert('Error', 'Failed to update SMS language.');
    }
  };

  const handleSaveGstin = async () => {
    if (!id) return;
    const trimmed = gstinInput.trim().toUpperCase();
    if (trimmed && !/^[0-9A-Za-z]{15}$/.test(trimmed)) {
      setGstinError('GSTIN must be 15 alphanumeric characters');
      return;
    }

    try {
      await updateCustomerProfile(id, { gstin: trimmed || null });
      setCustomer((prev) => (prev ? { ...(prev as any), gstin: trimmed || null } : null));
      setGstinModalVisible(false);
      setGstinError('');
    } catch {
      Alert.alert('Error', 'Failed to update GSTIN.');
    }
  };

  const handleSaveName = async () => {
    if (!id) return;
    const trimmed = nameInput.trim();
    if (!trimmed) {
      Alert.alert('Validation Error', 'Customer name is required.');
      return;
    }
    try {
      await updateCustomerProfile(id, { name: trimmed });
      setCustomer((prev) => (prev ? { ...(prev as any), name: trimmed } : null));
      setNameModalVisible(false);
    } catch {
      Alert.alert('Error', 'Failed to update customer name.');
    }
  };

  const handleSavePhone = async () => {
    if (!id) return;
    const trimmed = phoneInput.trim();
    try {
      await updateCustomerProfile(id, { phone: trimmed || null });
      setCustomer((prev) => (prev ? { ...(prev as any), phone: trimmed || null } : null));
      setPhoneModalVisible(false);
    } catch {
      Alert.alert('Error', 'Failed to update phone number.');
    }
  };

  const handleDeleteCustomer = () => {
    if (!customer) return;
    Alert.alert(
      'Delete Customer',
      `Are you sure you want to delete ${customer.name}? All ledger entries will be archived safely.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'DELETE',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteCustomer(customer.id);
              Alert.alert('Deleted', `${customer.name} has been archived.`);
              router.replace('/(tabs)/customers');
            } catch (err: any) {
              Alert.alert('Cannot Delete Customer', err?.message || 'Failed to delete customer.');
            }
          },
        },
      ]
    );
  };

  const formattedAddress = (customer as any)?.buildingNumber
    ? formatStructuredAddress({
        buildingNumber: (customer as any).buildingNumber,
        areaLocality: (customer as any).areaLocality,
        city: (customer as any).city,
        state: (customer as any).state,
        pincode: (customer as any).pincode,
      })
    : customer?.address || 'Add Address';

  const topInset = Math.max(insets?.top ?? 0, 16);

  return (
    <View style={[styles.container, { paddingTop: topInset }]}>
      {/* Top Header Bar */}
      <View style={styles.headerBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.backButton}
        >
          <ArrowLeft size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Customer Profile</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Profile Card & Avatar Section */}
        <View style={styles.avatarSection}>
          <View style={styles.avatarWrapper}>
            {(customer as any)?.photoUri ? (
              <Image source={{ uri: (customer as any).photoUri }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitial}>
                  {customer?.name?.charAt(0).toUpperCase() || 'C'}
                </Text>
              </View>
            )}
            <TouchableOpacity
              style={styles.cameraBadge}
              activeOpacity={0.8}
              onPress={handlePickPhoto}
            >
              <Camera size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <TouchableOpacity onPress={handlePickPhoto} style={styles.editPhotoLink}>
            <Text style={styles.editPhotoText}>Edit photo</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.businessCardButton}
            activeOpacity={0.7}
            onPress={handleShareBusinessCard}
          >
            <CreditCard size={18} color="#0052FF" />
            <Text style={styles.businessCardText}>SHARE YOUR BUSINESS CARD</Text>
          </TouchableOpacity>
        </View>

        {/* Info Rows Section */}
        <View style={styles.cardSection}>
          {/* Name */}
          <TouchableOpacity
            style={styles.infoRow}
            activeOpacity={0.7}
            onPress={() => {
              setNameInput(customer?.name || '');
              setNameModalVisible(true);
            }}
          >
            <User size={22} color="#475569" style={styles.rowIcon} />
            <View style={styles.rowBody}>
              <Text style={styles.rowLabel}>Name</Text>
              <Text style={styles.rowValue}>{customer?.name || 'Customer'}</Text>
            </View>
            <ChevronRight size={20} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Mobile Number */}
          <TouchableOpacity
            style={styles.infoRow}
            activeOpacity={0.7}
            onPress={() => {
              setPhoneInput(customer?.phone || '');
              setPhoneModalVisible(true);
            }}
          >
            <Phone size={22} color="#475569" style={styles.rowIcon} />
            <View style={styles.rowBody}>
              <Text style={styles.rowLabel}>Mobile Number</Text>
              <Text style={styles.rowValue}>{customer?.phone || 'Not provided'}</Text>
            </View>
            <ChevronRight size={20} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Address */}
          <TouchableOpacity
            style={styles.infoRow}
            activeOpacity={0.7}
            onPress={() => router.push(`/customers/${id}/address`)}
          >
            <MapPin size={22} color="#475569" style={styles.rowIcon} />
            <View style={styles.rowBody}>
              <Text style={styles.rowLabel}>Address</Text>
              <Text style={styles.rowValue} numberOfLines={2}>
                {formattedAddress}
              </Text>
            </View>
            <ChevronRight size={20} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* GSTIN */}
          <TouchableOpacity
            style={styles.infoRow}
            activeOpacity={0.7}
            onPress={() => {
              setGstinInput((customer as any)?.gstin || '');
              setGstinError('');
              setGstinModalVisible(true);
            }}
          >
            <FileText size={22} color="#475569" style={styles.rowIcon} />
            <View style={styles.rowBody}>
              <Text style={styles.rowLabel}>GSTIN</Text>
              <Text style={styles.rowValue}>{(customer as any)?.gstin || 'Add GSTIN'}</Text>
            </View>
            <ChevronRight size={20} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Change to Supplier */}
          <TouchableOpacity
            style={styles.infoRow}
            activeOpacity={0.7}
            onPress={() => setSupplierModalVisible(true)}
          >
            <ArrowLeftRight size={22} color="#475569" style={styles.rowIcon} />
            <View style={styles.rowBody}>
              <Text style={[styles.rowValue, { marginTop: 0 }]}>Change to Supplier</Text>
            </View>
            <ChevronRight size={20} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {/* Section Header: Customer Settings */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionHeaderText}>Customer Settings</Text>
        </View>

        {/* Customer Settings Rows */}
        <View style={styles.cardSection}>
          {/* Customer SMS Settings */}
          <TouchableOpacity
            style={styles.infoRow}
            activeOpacity={0.7}
            onPress={() => router.push(`/(tabs)/customers/${id}/sms-settings`)}
            testID="customer-profile-sms-settings-btn"
          >
            <MessageSquare size={22} color="#475569" style={styles.rowIcon} />
            <View style={styles.rowBody}>
              <Text style={styles.rowValue}>Customer SMS Settings</Text>
              <Text style={styles.rowSubtitle}>SMS will be sent on each entry</Text>
            </View>
            <ChevronRight size={20} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* SMS Language */}
          <TouchableOpacity
            style={styles.infoRow}
            activeOpacity={0.7}
            onPress={() => setLanguageModalVisible(true)}
          >
            <Languages size={22} color="#475569" style={styles.rowIcon} />
            <View style={styles.rowBody}>
              <Text style={styles.rowValue}>SMS Language</Text>
              <Text style={styles.rowSubtitle}>{(customer as any)?.smsLanguage || 'English'}</Text>
            </View>
            <ChevronRight size={20} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Transaction History Link */}
          <TouchableOpacity
            style={styles.infoRow}
            activeOpacity={0.7}
            onPress={() => {
              const link = `https://tallylake.app/statement/${customer?.id}`;
              Share.share({ message: `Customer Statement Link: ${link}` });
            }}
          >
            <Link2 size={22} color="#475569" style={styles.rowIcon} />
            <View style={styles.rowBody}>
              <Text style={styles.rowValue}>Transaction History Link</Text>
            </View>
            <ChevronRight size={20} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {/* Delete Customer Button */}
        <View style={styles.deleteContainer}>
          <TouchableOpacity
            style={styles.deleteButton}
            activeOpacity={0.8}
            onPress={handleDeleteCustomer}
          >
            <Trash2 size={18} color="#DC2626" />
            <Text style={styles.deleteButtonText}>DELETE CUSTOMER</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Customer to Supplier Bottom Sheet Modal */}
      <CustomerToSupplierModal
        visible={supplierModalVisible}
        onClose={() => setSupplierModalVisible(false)}
        customer={customer}
      />

      {/* SMS Language Picker Modal */}
      <Modal visible={languageModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.languageModalContent}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.languageModalTitle}>Select SMS Language</Text>
              <TouchableOpacity onPress={() => setLanguageModalVisible(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <FlatList
              data={SUPPORTED_SMS_LANGUAGES}
              keyExtractor={(item) => item.code}
              renderItem={({ item }) => {
                const isSelected = ((customer as any)?.smsLanguage || 'English') === item.code;
                return (
                  <TouchableOpacity
                    style={styles.languageItem}
                    onPress={() => handleSelectLanguage(item.code)}
                  >
                    <Text
                      style={[
                        styles.languageLabel,
                        isSelected ? styles.languageLabelSelected : null,
                      ]}
                    >
                      {item.label}
                    </Text>
                    {isSelected ? <Check size={18} color="#0052FF" /> : null}
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      </Modal>

      {/* GSTIN Input Modal */}
      <Modal visible={gstinModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.inputModalContent}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.languageModalTitle}>GSTIN</Text>
              <TouchableOpacity onPress={() => setGstinModalVisible(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.inputModalPrompt}>Enter 15-character GSTIN:</Text>
            <TextInput
              style={styles.modalTextInput}
              value={gstinInput}
              onChangeText={(text) => {
                setGstinInput(text.toUpperCase());
                if (gstinError) setGstinError('');
              }}
              placeholder="e.g. 29AAAAA0000A1Z5"
              autoCapitalize="characters"
              maxLength={15}
            />
            {gstinError ? <Text style={styles.modalErrorText}>{gstinError}</Text> : null}
            <View style={styles.modalButtonRow}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setGstinModalVisible(false)}
              >
                <Text style={styles.modalCancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSaveButton} onPress={handleSaveGstin}>
                <Text style={styles.modalSaveButtonText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Name Input Modal */}
      <Modal visible={nameModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.inputModalContent}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.languageModalTitle}>Customer Name</Text>
              <TouchableOpacity onPress={() => setNameModalVisible(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.modalTextInput}
              value={nameInput}
              onChangeText={setNameInput}
              placeholder="Customer Name"
              autoCapitalize="words"
            />
            <View style={styles.modalButtonRow}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setNameModalVisible(false)}
              >
                <Text style={styles.modalCancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSaveButton} onPress={handleSaveName}>
                <Text style={styles.modalSaveButtonText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Phone Input Modal */}
      <Modal visible={phoneModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.inputModalContent}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.languageModalTitle}>Mobile Number</Text>
              <TouchableOpacity onPress={() => setPhoneModalVisible(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.modalTextInput}
              value={phoneInput}
              onChangeText={setPhoneInput}
              placeholder="Mobile Number"
              keyboardType="phone-pad"
            />
            <View style={styles.modalButtonRow}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setPhoneModalVisible(false)}
              >
                <Text style={styles.modalCancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSaveButton} onPress={handleSavePhone}>
                <Text style={styles.modalSaveButtonText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  headerBar: {
    backgroundColor: '#0052FF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  backButton: {
    marginRight: spacing.md,
  },
  headerTitle: {
    ...typography.headingMedium,
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  scrollContent: {
    paddingBottom: spacing.xxxl,
  },
  avatarSection: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    paddingVertical: spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatarImage: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.bgSecondary,
  },
  avatarFallback: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 38,
    fontWeight: '700',
    color: '#1E40AF',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#0052FF',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editPhotoLink: {
    marginTop: spacing.xs,
    paddingVertical: spacing.xs,
  },
  editPhotoText: {
    ...typography.bodyMedium,
    color: '#0052FF',
    fontWeight: '600',
  },
  businessCardButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#0052FF',
    borderRadius: radii.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  businessCardText: {
    ...typography.caption,
    color: '#0052FF',
    fontWeight: '700',
    letterSpacing: 0.5,
    marginLeft: spacing.sm,
  },
  cardSection: {
    backgroundColor: '#FFFFFF',
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.borderSubtle,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  rowIcon: {
    marginRight: spacing.md,
  },
  rowBody: {
    flex: 1,
  },
  rowLabel: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 2,
  },
  rowValue: {
    ...typography.bodyLarge,
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  rowSubtitle: {
    ...typography.caption,
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  rowDivider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginLeft: 54,
  },
  sectionHeader: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginTop: spacing.md,
  },
  sectionHeaderText: {
    ...typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  deleteContainer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    marginTop: spacing.md,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#DC2626',
    borderRadius: radii.md,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  deleteButtonText: {
    ...typography.headingSmall,
    color: '#DC2626',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginLeft: spacing.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  languageModalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    width: '100%',
    maxHeight: 400,
    padding: spacing.lg,
  },
  inputModalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    width: '100%',
    padding: spacing.lg,
  },
  inputModalPrompt: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  modalTextInput: {
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 15,
    fontFamily: 'Segoe UI',
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  modalErrorText: {
    ...typography.caption,
    color: colors.statusDebit,
    marginBottom: spacing.sm,
  },
  modalButtonRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
  },
  modalCancelButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  modalCancelButtonText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  modalSaveButton: {
    backgroundColor: '#0052FF',
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  modalSaveButtonText: {
    ...typography.bodyMedium,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  languageModalTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  languageItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  languageLabel: {
    ...typography.bodyLarge,
    color: colors.textPrimary,
  },
  languageLabelSelected: {
    color: '#0052FF',
    fontWeight: '700',
  },
});
