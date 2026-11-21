import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Smartphone,
  Cloud,
  ChevronDown,
  CheckCircle2,
  Info,
  Check,
} from 'lucide-react-native';
import { colors, radii, spacing, fontFamilies } from '../../../theme/tokens';
import { SimSelectorModal } from '../../../components/SimSelectorModal';
import {
  getSmsSettings,
  saveSmsSettings,
  syncDeviceSimCards,
  SmsSettings,
  DEFAULT_SMS_SETTINGS,
} from '../../../services/sms';
import { buildEntrySmsMessage } from '@tally-lake/core';

const PREVIEW_LANGUAGES = [
  { key: 'English', label: 'English' },
  { key: 'Hindi', label: 'हिन्दी' },
  { key: 'Hinglish', label: 'Hinglish' },
  { key: 'Telugu', label: 'తెలుగు' },
];

export default function GlobalSmsSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SmsSettings>(DEFAULT_SMS_SETTINGS);
  const [simModalVisible, setSimModalVisible] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const [senderMode, setSenderMode] = useState<'MY_NUMBER' | 'CLOUD'>('MY_NUMBER');

  const businessName = 'Sri Krishna Foods';

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const synced = await syncDeviceSimCards();
      const s = synced || (await getSmsSettings());
      setSettings(s);
      setSelectedLanguage(s.defaultLanguage || 'English');
    } catch (err) {
      console.error('Failed to load SMS settings:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleToggleGlobalSms = async (value: boolean) => {
    const updated = { ...settings, globalFreeSmsEnabled: value };
    setSettings(updated);
    try {
      await saveSmsSettings({ globalFreeSmsEnabled: value });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save SMS setting');
      setSettings(settings);
    }
  };

  const handleSelectSimSlot = async (slot: 1 | 2, customLabel?: string, subId?: number) => {
    const patch: Partial<SmsSettings> = { preferredSimSlot: slot };
    if (customLabel) {
      if (slot === 1) patch.sim1Carrier = customLabel;
      else patch.sim2Carrier = customLabel;
    }
    if (subId !== undefined) {
      patch.preferredSubId = subId;
      if (slot === 1) patch.sim1SubId = subId;
      else patch.sim2SubId = subId;
    }
    const updated = { ...settings, ...patch };
    setSettings(updated);
    try {
      await saveSmsSettings(patch);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save SIM slot');
    }
  };

  const handleLanguageChange = async (lang: string) => {
    setSelectedLanguage(lang);
    try {
      await saveSmsSettings({ defaultLanguage: lang });
    } catch (err: any) {
      console.error('Failed to save default SMS language:', err);
    }
  };

  // Sample message text
  const sampleMessage = buildEntrySmsMessage({
    partyName: 'Akhilesh',
    amountMinor: 10000,
    entryType: 'YOU_GAVE',
    entryDate: '2026-11-16T07:51:00.000Z',
    totalBalanceMinor: 10000,
    businessName,
    language: selectedLanguage,
  });

  const activeSimLabel =
    settings.preferredSimSlot === 1 ? settings.sim1Carrier : settings.sim2Carrier;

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
      {/* 1. Deep Blue Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="sms-settings-back-btn"
        >
          <ArrowLeft size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>SMS Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 20 },
        ]}
      >
        {/* Global Enable / Disable Card */}
        <View style={styles.globalCard} testID="global-sms-toggle-card">
          <View style={styles.globalCardTextCol}>
            <Text style={styles.globalCardTitle}>Send Free SMS Automatically</Text>
            <Text style={styles.globalCardSub}>
              Dispatches SMS receipt from SIM card on transaction entry
            </Text>
          </View>
          <Switch
            value={settings.globalFreeSmsEnabled}
            onValueChange={handleToggleGlobalSms}
            trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
            thumbColor={settings.globalFreeSmsEnabled ? '#0D52BA' : '#F1F5F9'}
            testID="global-sms-switch"
          />
        </View>

        {/* 2. Sender Channel Option: "Send SMS from" */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeaderTitle}>Send SMS from:</Text>
            <Info size={16} color="#64748B" />
          </View>

          <View style={styles.senderChannelsRow}>
            {/* My Number (Active) */}
            <TouchableOpacity
              style={[styles.channelBtn, senderMode === 'MY_NUMBER' && styles.channelBtnActive]}
              onPress={() => setSenderMode('MY_NUMBER')}
              activeOpacity={0.8}
              testID="sender-channel-my-number"
            >
              <Smartphone size={18} color={senderMode === 'MY_NUMBER' ? '#0D52BA' : '#64748B'} />
              <Text
                style={[
                  styles.channelBtnText,
                  senderMode === 'MY_NUMBER' && styles.channelBtnTextActive,
                ]}
              >
                My Number
              </Text>
              {senderMode === 'MY_NUMBER' && (
                <View style={styles.activeCheckBadge}>
                  <Check size={12} color="#FFFFFF" strokeWidth={3} />
                </View>
              )}
            </TouchableOpacity>

            {/* TallyLake SMS (Cloud Badge) */}
            <TouchableOpacity
              style={[
                styles.channelBtn,
                styles.channelBtnDisabled,
                senderMode === 'CLOUD' && styles.channelBtnActive,
              ]}
              onPress={() => {
                Alert.alert(
                  'TallyLake Cloud SMS',
                  'TallyLake Cloud SMS routing requires an active business verification. Using your device SIM plan is free and always active.'
                );
              }}
              activeOpacity={0.8}
              testID="sender-channel-cloud"
            >
              <Cloud size={18} color="#94A3B8" />
              <View>
                <Text style={styles.channelBtnTextDisabled}>TallyLake SMS</Text>
                <Text style={styles.cloudBadgeText}>Cloud (Soon)</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3. SIM Card Selector Card */}
        <TouchableOpacity
          style={styles.simCardSelector}
          onPress={() => setSimModalVisible(true)}
          activeOpacity={0.8}
          testID="select-sim-card-btn"
        >
          <View style={styles.simIconWrap}>
            <Smartphone size={22} color="#0D52BA" />
          </View>
          <View style={styles.simDetailsCol}>
            <Text style={styles.simSelectorTitle}>Select SIM card for SMS</Text>
            <Text style={styles.simSelectorValue}>{activeSimLabel}</Text>
          </View>
          <ChevronDown size={20} color="#64748B" />
        </TouchableOpacity>

        {/* 4. Benefits Section matching sms-setting-preview.jpeg */}
        <View style={styles.benefitsCard} testID="sms-benefits-card">
          <Text style={styles.benefitsTitle}>Benefits:</Text>
          <View style={styles.benefitsList}>
            <View style={styles.benefitItem}>
              <CheckCircle2 size={18} color="#0D52BA" style={{ marginTop: 2 }} />
              <Text style={styles.benefitText}>SMS automatically sent with each entry</Text>
            </View>
            <View style={styles.benefitItem}>
              <CheckCircle2 size={18} color="#0D52BA" style={{ marginTop: 2 }} />
              <Text style={styles.benefitText}>Customer receives SMS from your trusted number</Text>
            </View>
            <View style={styles.benefitItem}>
              <CheckCircle2 size={18} color="#0D52BA" style={{ marginTop: 2 }} />
              <Text style={styles.benefitText}>Complete details with SMS - entry & balance</Text>
            </View>
          </View>
        </View>

        {/* 5. Sample Preview Card with Ribbon */}
        <View style={styles.samplePreviewContainer} testID="sms-sample-preview-card">
          <View style={styles.sampleCard}>
            {/* Top-left diagonal ribbon */}
            <View style={styles.ribbonContainer}>
              <View style={styles.ribbonBadge}>
                <Text style={styles.ribbonText}>Sample</Text>
              </View>
            </View>

            {/* Inner Header */}
            <View style={styles.sampleHeaderRow}>
              <View style={styles.sampleSenderRow}>
                <ArrowLeft size={16} color="#0D52BA" />
                <Text style={styles.sampleBizName}>{businessName}</Text>
              </View>
              <Text style={styles.sampleDateMeta}>Monday, 16 Nov, 07:51 AM</Text>
            </View>

            {/* Language Selector Chips */}
            <View style={styles.previewLangRow}>
              {PREVIEW_LANGUAGES.map((lang) => {
                const active = selectedLanguage.toLowerCase() === lang.key.toLowerCase();
                return (
                  <TouchableOpacity
                    key={lang.key}
                    style={[styles.previewLangChip, active && styles.previewLangChipActive]}
                    onPress={() => handleLanguageChange(lang.key)}
                  >
                    <Text
                      style={[
                        styles.previewLangChipText,
                        active && styles.previewLangChipTextActive,
                      ]}
                    >
                      {lang.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* White Chat Bubble */}
            <View style={styles.chatBubble}>
              <Text style={styles.chatBubbleText}>{sampleMessage}</Text>
            </View>

            {/* Footer Limit Notice */}
            <View style={styles.sampleFooterRow}>
              <Info size={14} color="#64748B" />
              <Text style={styles.sampleFooterText}>Max SMS Limit: As per your mobile plan</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* SIM Slot Selector Modal */}
      <SimSelectorModal
        visible={simModalVisible}
        onClose={() => setSimModalVisible(false)}
        currentSimSlot={settings.preferredSimSlot}
        sim1Label={settings.sim1Carrier}
        sim2Label={settings.sim2Carrier}
        onSelectSimSlot={handleSelectSimSlot}
      />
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
  globalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: spacing.md,
  },
  globalCardTextCol: {
    flex: 1,
  },
  globalCardTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  globalCardSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionHeaderTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    color: '#334155',
  },
  senderChannelsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: 4,
  },
  channelBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    gap: 8,
  },
  channelBtnActive: {
    borderColor: '#0D52BA',
    backgroundColor: '#EFF6FF',
  },
  channelBtnDisabled: {
    opacity: 0.8,
  },
  channelBtnText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#334155',
    flex: 1,
  },
  channelBtnTextActive: {
    fontFamily: fontFamilies.semiBold,
    color: '#0D52BA',
  },
  channelBtnTextDisabled: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#64748B',
  },
  activeCheckBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#0D52BA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cloudBadgeText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#94A3B8',
  },
  simCardSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: spacing.md,
  },
  simIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  simDetailsCol: {
    flex: 1,
  },
  simSelectorTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  simSelectorValue: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  benefitsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: spacing.sm,
  },
  benefitsTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  benefitsList: {
    gap: 8,
  },
  benefitItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  benefitText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
  },
  samplePreviewContainer: {
    marginTop: spacing.xs,
  },
  sampleCard: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    borderRadius: radii.lg,
    padding: spacing.md,
    paddingTop: spacing.lg,
    position: 'relative',
    overflow: 'hidden',
    gap: spacing.sm,
  },
  ribbonContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 10,
  },
  ribbonBadge: {
    backgroundColor: '#0D52BA',
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderBottomRightRadius: radii.md,
  },
  ribbonText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  sampleHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  sampleSenderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sampleBizName: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    color: '#0D52BA',
  },
  sampleDateMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#64748B',
  },
  previewLangRow: {
    flexDirection: 'row',
    gap: 6,
    marginVertical: 4,
  },
  previewLangChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: '#DBEAFE',
  },
  previewLangChipActive: {
    backgroundColor: '#0D52BA',
  },
  previewLangChipText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#1E40AF',
  },
  previewLangChipTextActive: {
    fontFamily: fontFamilies.semiBold,
    color: '#FFFFFF',
  },
  chatBubble: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    padding: spacing.md,
    elevation: 1,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chatBubbleText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  sampleFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  sampleFooterText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#64748B',
  },
});
