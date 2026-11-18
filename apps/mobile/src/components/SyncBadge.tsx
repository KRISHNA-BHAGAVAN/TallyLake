import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, CloudOff, Clock } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/tokens';
import { subscribeSyncStatus, SyncStatus } from '../sync/sync-engine';

export function SyncBadge() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<SyncStatus>({
    state: 'ONLINE_SYNCED',
    pendingCount: 0,
    lastSyncTime: null,
    error: null,
  });

  useEffect(() => {
    return subscribeSyncStatus(setStatus);
  }, []);

  let badgeText = t('common.synced');
  let bgColor: string = colors.bgSecondary;
  let textColor: string = colors.textSecondary;
  let showSpinner = false;
  let IconComponent = Check;

  switch (status.state) {
    case 'SYNCING':
      badgeText = t('common.syncing');
      bgColor = colors.brandSoft;
      textColor = colors.brandPrimary;
      showSpinner = true;
      break;
    case 'PENDING_SYNC':
      badgeText = `${t('common.pendingSync')} (${status.pendingCount})`;
      bgColor = colors.statusWarningSoft;
      textColor = colors.statusWarning;
      IconComponent = Clock;
      break;
    case 'OFFLINE':
      badgeText = t('common.offline');
      bgColor = colors.statusWarningSoft;
      textColor = colors.statusWarning;
      IconComponent = CloudOff;
      break;
    case 'ONLINE_SYNCED':
    default:
      badgeText = t('common.synced');
      bgColor = colors.bgSecondary;
      textColor = colors.textSecondary;
      IconComponent = Check;
      break;
  }

  return (
    <View style={[styles.badge, { backgroundColor: bgColor }]}>
      {showSpinner ? (
        <ActivityIndicator size="small" color={textColor} style={styles.spinner} />
      ) : (
        <IconComponent size={12} color={textColor} strokeWidth={2.5} style={styles.icon} />
      )}
      <Text style={[styles.text, { color: textColor }]}>{badgeText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  spinner: {
    marginRight: 4,
  },
  icon: {
    marginRight: 4,
  },
  text: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
