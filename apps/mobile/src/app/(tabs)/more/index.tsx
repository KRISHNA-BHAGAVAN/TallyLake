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
import { useAuth } from '../../../auth/auth-context';
import { triggerSync } from '../../../sync/sync-engine';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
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

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Business & Account Card */}
        <Card>
          <Text style={styles.bizName}>{business?.name || 'Primary Business Book'}</Text>
          <Text style={styles.bizSub}>Owner: {business?.ownerName || 'Business Owner'}</Text>
          <Text style={styles.bizSub}>Phone: {user?.phone || 'Offline Account'}</Text>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>Role: {user?.role || 'OWNER'}</Text>
          </View>
        </Card>

        {/* Language Selection */}
        <Card style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>🌐 {t('more.language')}</Text>
          <View style={styles.langRow}>
            <TouchableOpacity
              onPress={() => handleLanguageSwitch('en')}
              style={[styles.langBtn, i18n.language === 'en' && styles.langBtnActive]}
            >
              <Text style={[styles.langText, i18n.language === 'en' && styles.langTextActive]}>
                English
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => handleLanguageSwitch('te')}
              style={[styles.langBtn, i18n.language === 'te' && styles.langBtnActive]}
            >
              <Text style={[styles.langText, i18n.language === 'te' && styles.langTextActive]}>
                తెలుగు (Telugu)
              </Text>
            </TouchableOpacity>
          </View>
        </Card>

        {/* Navigation Items */}
        <Card style={styles.sectionCard}>
          <TouchableOpacity style={styles.menuRow} onPress={() => router.push('/more/inventory')}>
            <Text style={styles.menuLabel}>📦 {t('more.inventory')}</Text>
            <Text style={styles.menuArrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          <TouchableOpacity style={styles.menuRow} onPress={() => router.push('/more/faq')}>
            <Text style={styles.menuLabel}>❓ {t('more.faq')}</Text>
            <Text style={styles.menuArrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          <TouchableOpacity style={styles.menuRow} onPress={() => setPinModalVisible(true)}>
            <View>
              <Text style={styles.menuLabel}>🔒 {t('more.appLock')}</Text>
              <Text style={styles.menuSub}>
                {hasAppPin ? 'Status: PIN Enabled' : 'Status: Disabled'}
              </Text>
            </View>
            <Text style={styles.menuArrow}>›</Text>
          </TouchableOpacity>
        </Card>

        {/* Sync & Cloud Backup Card */}
        <Card style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>☁️ {t('more.backupStatus')}</Text>
          <Text style={styles.syncNote}>
            All financial entries and customer ledgers are saved locally on your phone first.
            Changes automatically synchronize whenever an internet connection is available.
          </Text>
          <Button
            title="Sync Now"
            variant="outline"
            onPress={handleManualSync}
            loading={syncing}
            style={{ marginTop: spacing.sm }}
          />
        </Card>

        {/* Login / Logout */}
        {isAuthenticated ? (
          <Button
            title="Log Out"
            variant="outline"
            onPress={logout}
            style={styles.logoutBtn}
            textStyle={{ color: colors.statusDebit }}
          />
        ) : (
          <Button
            title="Log In / Activate Device"
            variant="brand"
            onPress={() => router.push('/(auth)/login')}
            style={styles.logoutBtn}
          />
        )}
      </ScrollView>

      {/* App Lock PIN Modal */}
      <Modal visible={pinModalVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <Card style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('auth.setPinTitle')}</Text>
            <Text style={styles.modalSub}>
              Enter a 4-digit PIN to secure your app, or leave blank to remove lock.
            </Text>

            <TextInput
              style={styles.pinInput}
              placeholder="••••"
              keyboardType="number-pad"
              maxLength={4}
              secureTextEntry
              value={newPin}
              onChangeText={setNewPin}
              autoFocus
            />

            <Button
              title={t('common.save')}
              variant="brand"
              onPress={handleSavePin}
              style={{ marginTop: spacing.md }}
            />
            <Button
              title={t('common.cancel')}
              variant="outline"
              onPress={() => setPinModalVisible(false)}
              style={{ marginTop: spacing.sm }}
            />
          </Card>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  scroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  bizName: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  bizSub: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
  },
  roleBadge: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.sm,
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
  },
  roleText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  sectionCard: {
    backgroundColor: colors.bgPrimary,
    marginTop: spacing.md,
    padding: spacing.md,
  },
  sectionTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  langRow: {
    flexDirection: 'row',
  },
  langBtn: {
    flex: 1,
    paddingVertical: spacing.md,
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginHorizontal: 4,
    backgroundColor: colors.bgSecondary,
  },
  langBtnActive: {
    backgroundColor: colors.brandSoft,
    borderColor: colors.brandPrimary,
  },
  langText: {
    ...typography.bodyMedium,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  langTextActive: {
    color: colors.brandPrimary,
    fontWeight: '700',
  },
  menuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  menuLabel: {
    ...typography.bodyMedium,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  menuSub: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  menuArrow: {
    fontSize: 20,
    color: colors.textSecondary,
  },
  menuDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginVertical: spacing.xs,
  },
  syncNote: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  logoutBtn: {
    marginTop: spacing.xl,
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    backgroundColor: colors.bgPrimary,
    padding: spacing.lg,
  },
  modalTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  modalSub: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  pinInput: {
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.md,
    textAlign: 'center',
    fontSize: 24,
    letterSpacing: 10,
    color: colors.textPrimary,
  },
});
