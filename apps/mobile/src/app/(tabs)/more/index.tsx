import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  Package,
  HelpCircle,
  Lock,
  Cloud,
  Languages,
  LogOut,
  ChevronRight,
  ShieldCheck,
  Building,
  RefreshCw,
} from 'lucide-react-native';
import { useAuth } from '../../../auth/auth-context';
import { triggerSync } from '../../../sync/sync-engine';
import { SyncBadge } from '../../../components/SyncBadge';
import { colors, radii, spacing, typography } from '../../../theme/tokens';

export default function MoreScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { user, business, isAuthenticated, logout, token, deviceId, hasAppPin, setAppPin } =
    useAuth();

  const [syncing, setSyncing] = useState(false);
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [newPin, setNewPin] = useState('');

  const apiUrl = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8787';

  const handleLanguageSwitch = (lang: 'en' | 'te') => {
    i18n.changeLanguage(lang);
  };

  const handleManualSync = async () => {
    if (!token) {
      Alert.alert(t('common.error'), 'Login required to synchronize with cloud.');
      return;
    }
    setSyncing(true);
    const success = await triggerSync(apiUrl, token, deviceId);
    setSyncing(false);
    if (success) {
      Alert.alert(t('common.success'), 'Data synchronized successfully.');
    } else {
      Alert.alert(t('common.error'), 'Sync failed or device is offline.');
    }
  };

  const handleSavePin = async () => {
    if (newPin.length !== 4 && newPin.length !== 0) {
      Alert.alert(t('common.error'), 'PIN must be 4 digits, or empty to disable.');
      return;
    }
    await setAppPin(newPin);
    setPinModalVisible(false);
    setNewPin('');
    Alert.alert(t('common.success'), newPin ? 'App Lock PIN enabled.' : 'App Lock PIN removed.');
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>{t('more.title')}</Text>
        <SyncBadge />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Business Profile Card */}
        <View style={styles.bizCard}>
          <View style={styles.bizIconContainer}>
            <Building size={22} color="#0052FF" strokeWidth={2} />
          </View>
          <View style={styles.bizDetails}>
            <Text style={styles.bizName}>{business?.name || 'Primary Business Book'}</Text>
            <Text style={styles.bizSub}>Owner: {business?.ownerName || 'Business Owner'}</Text>
            <Text style={styles.bizPhone}>Phone: {user?.phone || 'Offline Account'}</Text>
          </View>
        </View>

        {/* Menu Section 1: Business Operations */}
        <View style={styles.menuSection}>
          <Text style={styles.sectionHeader}>OPERATIONS</Text>

          <TouchableOpacity
            style={styles.menuItem}
            activeOpacity={0.7}
            onPress={() => router.push('/more/inventory')}
          >
            <View style={styles.menuIconContainer}>
              <Package size={22} color="#334155" strokeWidth={1.75} />
            </View>
            <View style={styles.menuContent}>
              <Text style={styles.menuLabel}>{t('more.inventory')}</Text>
              <Text style={styles.menuSubText}>Manage stock, items and pricing</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" strokeWidth={2} />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuItem}
            activeOpacity={0.7}
            onPress={() => router.push('/more/faq')}
          >
            <View style={styles.menuIconContainer}>
              <HelpCircle size={22} color="#334155" strokeWidth={1.75} />
            </View>
            <View style={styles.menuContent}>
              <Text style={styles.menuLabel}>{t('more.faq')}</Text>
              <Text style={styles.menuSubText}>Telugu & English guide, offline help</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" strokeWidth={2} />
          </TouchableOpacity>
        </View>

        {/* Menu Section 2: Security & Sync */}
        <View style={styles.menuSection}>
          <Text style={styles.sectionHeader}>PREFERENCES & SECURITY</Text>

          <TouchableOpacity
            style={styles.menuItem}
            activeOpacity={0.7}
            onPress={() => setPinModalVisible(true)}
          >
            <View style={styles.menuIconContainer}>
              <Lock size={22} color="#334155" strokeWidth={1.75} />
            </View>
            <View style={styles.menuContent}>
              <Text style={styles.menuLabel}>{t('more.appLock')}</Text>
              <Text style={styles.menuSubText}>
                {hasAppPin ? '4-Digit PIN & Biometrics active' : 'Lock disabled'}
              </Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" strokeWidth={2} />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuItem}
            activeOpacity={0.7}
            onPress={handleManualSync}
            disabled={syncing}
          >
            <View style={styles.menuIconContainer}>
              <Cloud size={22} color="#334155" strokeWidth={1.75} />
            </View>
            <View style={styles.menuContent}>
              <Text style={styles.menuLabel}>{t('more.cloudSync')}</Text>
              <Text style={styles.menuSubText}>Sync local ledger changes to cloud</Text>
            </View>
            <RefreshCw size={16} color={syncing ? '#0052FF' : '#94A3B8'} strokeWidth={2} />
          </TouchableOpacity>

          <View style={styles.divider} />

          {/* Language Toggle in Menu */}
          <View style={styles.menuItem}>
            <View style={styles.menuIconContainer}>
              <Languages size={22} color="#334155" strokeWidth={1.75} />
            </View>
            <View style={styles.menuContent}>
              <Text style={styles.menuLabel}>{t('more.language')}</Text>
              <Text style={styles.menuSubText}>Select preferred language</Text>
            </View>
            <View style={styles.langPills}>
              <TouchableOpacity
                onPress={() => handleLanguageSwitch('en')}
                style={[styles.langPill, i18n.language === 'en' && styles.langPillActive]}
              >
                <Text
                  style={[styles.langPillText, i18n.language === 'en' && styles.langPillTextActive]}
                >
                  EN
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleLanguageSwitch('te')}
                style={[styles.langPill, i18n.language === 'te' && styles.langPillActive]}
              >
                <Text
                  style={[styles.langPillText, i18n.language === 'te' && styles.langPillTextActive]}
                >
                  తెలుగు
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Sign Out / Account */}
        <View style={styles.menuSection}>
          {isAuthenticated ? (
            <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={logout}>
              <View style={styles.menuIconContainer}>
                <LogOut size={22} color="#DC2626" strokeWidth={1.75} />
              </View>
              <View style={styles.menuContent}>
                <Text style={[styles.menuLabel, { color: '#DC2626' }]}>Sign Out</Text>
                <Text style={styles.menuSubText}>Logs out of active session</Text>
              </View>
              <ChevronRight size={18} color="#94A3B8" strokeWidth={2} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={0.7}
              onPress={() => router.push('/(auth)/login')}
            >
              <View style={styles.menuIconContainer}>
                <ShieldCheck size={22} color="#0052FF" strokeWidth={1.75} />
              </View>
              <View style={styles.menuContent}>
                <Text style={[styles.menuLabel, { color: '#0052FF' }]}>
                  Log In / Activate Cloud
                </Text>
                <Text style={styles.menuSubText}>Verify via WhatsApp OTP</Text>
              </View>
              <ChevronRight size={18} color="#94A3B8" strokeWidth={2} />
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* App Lock PIN Modal */}
      <Modal visible={pinModalVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('auth.setPinTitle')}</Text>
            <Text style={styles.modalSub}>
              Enter a 4-digit PIN to secure your app, or leave blank to remove lock.
            </Text>

            <TextInput
              style={styles.pinInput}
              placeholder="••••"
              placeholderTextColor="#94A3B8"
              keyboardType="number-pad"
              maxLength={4}
              secureTextEntry
              value={newPin}
              onChangeText={setNewPin}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setPinModalVisible(false);
                  setNewPin('');
                }}
              >
                <Text style={styles.modalCancelText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSaveBtn} onPress={handleSavePin}>
                <Text style={styles.modalSaveText}>{t('common.save')}</Text>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 48,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  scroll: {
    padding: 16,
    paddingBottom: 40,
  },
  bizCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  bizIconContainer: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  bizDetails: {
    flex: 1,
  },
  bizName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  bizSub: {
    fontSize: 13,
    color: '#64748B',
  },
  bizPhone: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  menuSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    overflow: 'hidden',
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.8,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  menuIconContainer: {
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  menuContent: {
    flex: 1,
  },
  menuLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1E293B',
    marginBottom: 2,
  },
  menuSubText: {
    fontSize: 12,
    color: '#64748B',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 62,
  },
  langPills: {
    flexDirection: 'row',
    gap: 6,
  },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
  },
  langPillActive: {
    backgroundColor: '#0052FF',
  },
  langPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  langPillTextActive: {
    color: '#FFFFFF',
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    padding: 24,
    borderRadius: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },
  modalSub: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 20,
  },
  pinInput: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 14,
    fontSize: 24,
    textAlign: 'center',
    letterSpacing: 16,
    color: '#0F172A',
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  modalSaveBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#0052FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
