import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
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
  let bgColor: string = colors.statusCreditSoft;
  let textColor: string = colors.statusCredit;
  let showSpinner = false;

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
      break;
    case 'OFFLINE':
      badgeText = t('common.offline');
      bgColor = colors.statusWarningSoft;
      textColor = colors.statusWarning;
      break;
    case 'ONLINE_SYNCED':
    default:
      badgeText = t('common.synced');
      bgColor = colors.statusCreditSoft;
      textColor = colors.statusCredit;
      break;
  }

  return (
    <View style={[styles.badge, { backgroundColor: bgColor }]}>
      {showSpinner && <ActivityIndicator size="small" color={textColor} style={styles.spinner} />}
      <Text style={[styles.text, { color: textColor }]}>{badgeText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
  },
  spinner: {
    marginRight: spacing.xs,
  },
  text: {
    ...typography.caption,
    fontWeight: '600',
  },
});
