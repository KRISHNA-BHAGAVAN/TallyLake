import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Switch,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  MessageSquare,
  AlertTriangle,
  ChevronRight,
  Info,
  CheckCircle2,
} from 'lucide-react-native';
import { colors, radii, spacing, fontFamilies } from '../../../../theme/tokens';
import { getLocalCustomerById, updateCustomerProfile } from '../../../../db/local-queries';
import { validatePartyPhone } from '../../../../services/sms';
import { buildEntrySmsMessage } from '@tally-lake/core';
import type { Customer } from '@tally-lake/contracts';

const PREVIEW_LANGUAGES = [
  { key: 'English', label: 'English' },
  { key: 'Hindi', label: 'हिन्दी' },
  { key: 'Hinglish', label: 'Hinglish' },
  { key: 'Telugu', label: 'తెలుగు' },
];

export default function CustomerSmsSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const [isUpdating, setIsUpdating] = useState(false);

  const businessName = 'Sri Krishna Foods';

  const loadCustomer = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const c = await getLocalCustomerById(id);
      if (c) {
        setCustomer(c);
        setSmsEnabled(c.smsEnabled !== false);
        setSelectedLanguage(c.smsLanguage || 'English');
      }
    } catch (err) {
      console.error('Failed to load customer for SMS settings:', err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadCustomer();
  }, [loadCustomer]);

  const phoneValidation = validatePartyPhone(customer?.phone);
  const isPhoneValid = phoneValidation.valid;

  const handleToggleSms = async (value: boolean) => {
    if (!id) return;
    if (value && !isPhoneValid) {
      Alert.alert(
        'Valid Phone Number Required',
        'Cannot enable SMS alerts for a customer with a missing or invalid phone number. Please update the phone number first.'
      );
      return;
    }
    setSmsEnabled(value);
    setIsUpdating(true);
    try {
      await updateCustomerProfile(id, {
        smsEnabled: value,
      });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update SMS settings');
      setSmsEnabled(!value);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleLanguageChange = async (lang: string) => {
    if (!id) return;
    setSelectedLanguage(lang);
    setIsUpdating(true);
    try {
      await updateCustomerProfile(id, {
        smsLanguage: lang,
      });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save SMS language');
    } finally {
      setIsUpdating(false);
    }
  };

  // Sample SMS message preview
  const previewMessage = buildEntrySmsMessage({
    partyName: customer?.name || 'Customer Name',
    amountMinor: 10000, // Rs 100
    entryType: 'YOU_GAVE',
    entryDate: new Date().toISOString(),
    totalBalanceMinor: 10000,
    businessName,
    language: selectedLanguage,
  });

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color="#0D52BA" />
        <Text style={styles.loadingText}>Loading SMS settings...</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* 1. Header (Deep Blue) */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="customer-sms-back-btn"
        >
          <ArrowLeft size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Customer SMS Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 20 },
        ]}
      >
        {/* Phone Validation Warning Card if phone is invalid */}
        {!isPhoneValid && (
          <View style={styles.warningCard} testID="sms-phone-warning-card">
            <View style={styles.warningHeaderRow}>
              <AlertTriangle size={20} color="#D97706" />
              <Text style={styles.warningTitle}>Missing / Invalid Phone</Text>
            </View>
            <Text style={styles.warningDesc}>
              {customer?.phone
                ? `Phone "${customer.phone}" is invalid. A valid 10-digit mobile number is required to send transaction SMS.`
                : 'Customer has no phone number attached. Transaction SMS cannot be delivered.'}
            </Text>
            <TouchableOpacity
              style={styles.warningBtn}
              onPress={() => router.push(`/(tabs)/customers/${id}/profile`)}
              testID="sms-update-phone-btn"
            >
              <Text style={styles.warningBtnText}>Update Phone in Profile</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 2. Primary Switch Card matching send-free-sms.jpeg */}
        <View style={styles.switchCard} testID="customer-sms-switch-card">
          <View style={styles.switchTopRow}>
            <View style={styles.iconCircle}>
              <MessageSquare size={22} color="#0D52BA" />
            </View>
            <View style={styles.switchTextCol}>
              <Text style={styles.switchTitle}>Send Free SMS</Text>
              <Text style={styles.switchSubtitle}>SMS will be sent on each entry</Text>
            </View>
            <Switch
              value={smsEnabled && isPhoneValid}
              onValueChange={handleToggleSms}
              disabled={!isPhoneValid || isUpdating}
              trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
              thumbColor={smsEnabled && isPhoneValid ? '#0D52BA' : '#F1F5F9'}
              testID="customer-sms-toggle"
            />
          </View>

          <View style={styles.cardDivider} />

          {/* Card Footer Link */}
          <TouchableOpacity
            style={styles.changeSettingsLink}
            onPress={() => router.push('/(tabs)/settings/sms')}
            activeOpacity={0.7}
            testID="customer-change-sms-settings-link"
          >
            <Text style={styles.simNoteText}>SMS sent from your SIM card</Text>
            <View style={styles.linkRow}>
              <Text style={styles.linkText}>Change SMS Settings</Text>
              <ChevronRight size={16} color="#0D52BA" />
            </View>
          </TouchableOpacity>
        </View>

        {/* Notice Info Card */}
        <View style={styles.noticeCard}>
          <Info size={18} color="#0D52BA" style={{ marginTop: 2 }} />
          <Text style={styles.noticeText}>
            SMS will be sent from your SIM card using your existing SMS plan.
          </Text>
        </View>

        {/* 3. Language Selector & Sample Message Preview */}
        <View style={styles.previewSection}>
          <Text style={styles.previewSectionTitle}>SMS Language & Preview</Text>
          <Text style={styles.previewSectionSubtitle}>
            Choose the language for transaction alerts sent to {customer?.name || 'this customer'}.
          </Text>

          {/* Language Tabs */}
          <View style={styles.langTabsRow}>
            {PREVIEW_LANGUAGES.map((lang) => {
              const active = selectedLanguage.toLowerCase() === lang.key.toLowerCase();
              return (
                <TouchableOpacity
                  key={lang.key}
                  style={[styles.langTab, active && styles.langTabActive]}
                  onPress={() => handleLanguageChange(lang.key)}
                  activeOpacity={0.7}
                  testID={`sms-lang-tab-${lang.key.toLowerCase()}`}
                >
                  <Text style={[styles.langTabText, active && styles.langTabTextActive]}>
                    {lang.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Sample Bubble Preview */}
          <View style={styles.bubbleCard} testID="sms-preview-bubble">
            <View style={styles.bubbleHeader}>
              <Text style={styles.bubbleSender}>{businessName}</Text>
              <Text style={styles.bubbleTime}>Just now</Text>
            </View>
            <Text style={styles.bubbleBody}>{previewMessage}</Text>
            <View style={styles.bubbleFooter}>
              <CheckCircle2 size={14} color="#16A34A" />
              <Text style={styles.bubbleFooterText}>Delivered via SIM SMS</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  loadingText: {
    marginTop: spacing.md,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    color: '#64748B',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0D52BA',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  backBtn: {
    padding: 6,
  },
  headerTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 18,
    color: '#FFFFFF',
    flex: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
  },
  warningCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 8,
  },
  warningHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  warningTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    color: '#B45309',
  },
  warningDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#78350F',
    lineHeight: 18,
  },
  warningBtn: {
    marginTop: 4,
    alignSelf: 'flex-start',
    backgroundColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  warningBtnText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  switchCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.md,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  switchTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchTextCol: {
    flex: 1,
  },
  switchTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 16,
    color: colors.textPrimary,
  },
  switchSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: spacing.md,
  },
  changeSettingsLink: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  simNoteText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#64748B',
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  linkText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13,
    color: '#0D52BA',
  },
  noticeCard: {
    flexDirection: 'row',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 10,
    alignItems: 'flex-start',
  },
  noticeText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#1E40AF',
    lineHeight: 18,
  },
  previewSection: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  previewSectionTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  previewSectionSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#64748B',
  },
  langTabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: spacing.xs,
  },
  langTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.full,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  langTabActive: {
    backgroundColor: '#0D52BA',
    borderColor: '#0D52BA',
  },
  langTabText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#475569',
  },
  langTabTextActive: {
    fontFamily: fontFamilies.semiBold,
    color: '#FFFFFF',
  },
  bubbleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  bubbleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bubbleSender: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13,
    color: '#0D52BA',
  },
  bubbleTime: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#94A3B8',
  },
  bubbleBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 20,
    backgroundColor: '#F8FAFC',
    padding: spacing.sm,
    borderRadius: radii.sm,
  },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-end',
  },
  bubbleFooterText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#16A34A',
  },
});
