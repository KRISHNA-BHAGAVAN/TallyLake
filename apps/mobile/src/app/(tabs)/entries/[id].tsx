import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Modal,
  Alert,
  Share,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Share2,
  MessageSquare,
  Cloud,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import {
  getLocalLedgerEntryById,
  getLocalSupplierLedgerEntryById,
  getLocalCustomerById,
  getLocalSupplierById,
  getLocalLedger,
  getLocalSupplierLedger,
  reverseLocalLedgerEntry,
  reverseLocalSupplierLedgerEntry,
} from '../../../db/local-queries';
import {
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateSupplierBalance,
  calculateSupplierRunningBalances,
  formatINR,
  buildEntrySmsMessage,
} from '@tally-lake/core';
import type { Customer, Supplier } from '@tally-lake/contracts';

export default function EntryDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    id: string;
    partyType?: string;
    partyId?: string;
  }>();

  const entryId = params.id;
  const isSupplier = params.partyType?.toUpperCase() === 'SUPPLIER';

  const [loading, setLoading] = useState(true);
  const [entry, setEntry] = useState<any>(null);
  const [party, setParty] = useState<Customer | Supplier | null>(null);
  const [runningBalanceMinor, setRunningBalanceMinor] = useState<number>(0);
  const [currentNetBalanceMinor, setCurrentNetBalanceMinor] = useState<number>(0);
  const [photoModalVisible, setPhotoModalVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const businessName = 'Sri Krishna Foods';

  const loadData = useCallback(async () => {
    if (!entryId) return;
    setLoading(true);
    try {
      if (isSupplier) {
        const suppEntry = await getLocalSupplierLedgerEntryById(entryId);
        if (suppEntry) {
          setEntry(suppEntry);
          const pId = params.partyId || suppEntry.supplierId;
          const s = await getLocalSupplierById(pId);
          setParty(s);

          const allEntries = await getLocalSupplierLedger(pId);
          const bal = calculateSupplierBalance(allEntries);
          setCurrentNetBalanceMinor(bal.netBalanceMinor);

          const runningList = calculateSupplierRunningBalances(allEntries);
          const currentRunning = runningList.find((r) => r.id === entryId);
          setRunningBalanceMinor(currentRunning?.runningBalanceMinor ?? suppEntry.amountMinor);
        }
      } else {
        const custEntry = await getLocalLedgerEntryById(entryId);
        if (custEntry) {
          setEntry(custEntry);
          const pId = params.partyId || custEntry.customerId;
          const c = await getLocalCustomerById(pId);
          setParty(c);

          const allEntries = await getLocalLedger(pId);
          const bal = calculateCustomerBalance(allEntries);
          setCurrentNetBalanceMinor(bal.netBalanceMinor);

          const runningList = calculateRunningBalances(allEntries);
          const currentRunning = runningList.find((r) => r.id === entryId);
          setRunningBalanceMinor(currentRunning?.runningBalanceMinor ?? custEntry.amountMinor);
        }
      }
    } catch (err) {
      console.error('Failed to load entry details:', err);
    } finally {
      setLoading(false);
    }
  }, [entryId, isSupplier, params.partyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color="#0D52BA" />
        <Text style={styles.loadingText}>Loading entry details...</Text>
      </View>
    );
  }

  if (!entry) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Entry Details</Text>
        </View>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Entry not found or has been removed.</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => router.back()}>
            <Text style={styles.retryBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const isReversed = entry.status === 'REVERSED';
  const isGave = entry.entryType === 'YOU_GAVE';
  const partyName = party?.name || 'Party';
  const partyPhone = party?.phone || '';
  const partyInitial = partyName.charAt(0).toUpperCase() || 'P';

  // Format Date and Time: "25 Oct 26 · 01:27 PM"
  const formatDateTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const months = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];
      const day = d.getDate();
      const month = months[d.getMonth()];
      const yr = String(d.getFullYear()).slice(-2);
      let hours = d.getHours();
      const minutes = String(d.getMinutes()).padStart(2, '0');
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      hours = hours ? hours : 12;
      const strHours = String(hours).padStart(2, '0');
      return `${day} ${month} ${yr} · ${strHours}:${minutes} ${ampm}`;
    } catch {
      return dateStr;
    }
  };

  const formattedDateTime = formatDateTime(entry.occurredAt);
  const formattedAmount = formatINR(entry.amountMinor);
  const formattedRunningBalance = formatINR(Math.abs(runningBalanceMinor));

  // Projected balance after reversal
  let projectedBalanceMinor = currentNetBalanceMinor;
  if (!isReversed) {
    if (isSupplier) {
      projectedBalanceMinor = isGave
        ? currentNetBalanceMinor + entry.amountMinor
        : currentNetBalanceMinor - entry.amountMinor;
    } else {
      projectedBalanceMinor = isGave
        ? currentNetBalanceMinor - entry.amountMinor
        : currentNetBalanceMinor + entry.amountMinor;
    }
  }

  // Handle Edit
  const handleEdit = () => {
    if (isReversed) {
      Alert.alert('Cannot Edit', 'Reversed entries cannot be edited.');
      return;
    }
    const targetPartyId = isSupplier ? entry.supplierId : entry.customerId;
    if (isSupplier) {
      router.push(`/(tabs)/suppliers/${targetPartyId}/transaction?entryId=${entry.id}&mode=edit`);
    } else {
      router.push(`/(tabs)/customers/${targetPartyId}/transaction?entryId=${entry.id}&mode=edit`);
    }
  };

  // Handle Delete (Non-destructive reversal)
  const handleDelete = () => {
    if (isReversed) {
      Alert.alert('Already Reversed', 'This entry has already been reversed.');
      return;
    }

    const currentFormatted = formatINR(Math.abs(currentNetBalanceMinor));
    const projectedFormatted = formatINR(Math.abs(projectedBalanceMinor));

    Alert.alert(
      'Delete Entry',
      `Deleting this entry of ${formattedAmount} will adjust the balance from ${currentFormatted} to ${projectedFormatted}. Are you sure you want to delete this entry?`,
      [
        { text: 'CANCEL', style: 'cancel' },
        {
          text: 'DELETE',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              if (isSupplier) {
                await reverseLocalSupplierLedgerEntry(entry.id, 'User deleted entry');
              } else {
                await reverseLocalLedgerEntry(entry.id, 'User deleted entry');
              }
              Alert.alert('Success', 'Entry deleted successfully.', [
                {
                  text: 'OK',
                  onPress: () => router.back(),
                },
              ]);
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Failed to delete entry');
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  // Handle Share Receipt
  const handleShare = async () => {
    const typeLabel = isGave ? 'You Gave' : 'You Got';
    const balanceStatus = runningBalanceMinor >= 0 ? 'Due' : 'Advance';

    const receipt = [
      '--- TRANSACTION RECEIPT ---',
      `Business: ${businessName}`,
      `Party: ${partyName}`,
      partyPhone ? `Phone: ${partyPhone}` : '',
      `Date & Time: ${formattedDateTime}`,
      `Type: ${typeLabel}`,
      `Amount: ${formattedAmount}`,
      entry.description ? `Notes: ${entry.description}` : '',
      `Running Balance: ${formattedRunningBalance} ${balanceStatus}`,
      `Status: ${isReversed ? 'REVERSED' : 'Confirmed & Backed Up'}`,
      'Shared via TallyLake',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await Share.share({
        message: receipt,
        title: `Transaction Receipt - ${partyName}`,
      });
    } catch (err) {
      console.error('Error sharing receipt:', err);
    }
  };

  // Attached Photo / Document URI
  const photoUri =
    entry.attachmentUri ||
    (entry.attachments && entry.attachments.length > 0
      ? entry.attachments[0]?.localFilePath
      : null);

  // SMS Text Preview
  const smsText = buildEntrySmsMessage({
    partyName,
    amountMinor: entry.amountMinor,
    entryType: entry.entryType,
    entryDate: entry.occurredAt,
    totalBalanceMinor: currentNetBalanceMinor,
    businessName,
  });

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="entry-details-back-btn"
        >
          <ArrowLeft size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Entry Details</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 80 }]}
      >
        {/* Reversal Banner if reversed */}
        {isReversed && (
          <View style={styles.reversedBanner} testID="entry-reversed-banner">
            <Text style={styles.reversedBannerText}>
              REVERSED · {entry.reversalReason || 'Entry has been reversed'}
            </Text>
          </View>
        )}

        {/* Hero Card */}
        <View style={styles.heroCard}>
          {/* Party Row & Amount */}
          <View style={styles.partyRow}>
            <View style={styles.avatarWrap}>
              <Text style={styles.avatarText}>{partyInitial}</Text>
            </View>
            <View style={styles.partyMeta}>
              <Text style={styles.partyName} numberOfLines={1}>
                {partyName}
              </Text>
              <Text style={styles.dateTimeText}>{formattedDateTime}</Text>
            </View>
            <View style={styles.amountWrap}>
              <Text
                style={[
                  styles.amountText,
                  { color: isGave ? colors.statusDebit : colors.statusCredit },
                ]}
                testID="entry-details-amount"
              >
                {formattedAmount}
              </Text>
              <Text style={styles.entryTypeCaption}>{isGave ? 'You gave' : 'You got'}</Text>
            </View>
          </View>

          <View style={styles.divider} />

          {/* Details / Notes */}
          <View style={styles.detailsSection}>
            <Text style={styles.sectionCaption}>Details</Text>
            <Text style={styles.detailsText}>{entry.description || 'No description entered'}</Text>

            {photoUri ? (
              <TouchableOpacity
                onPress={() => setPhotoModalVisible(true)}
                style={styles.thumbnailWrap}
                activeOpacity={0.8}
                testID="entry-details-photo-thumbnail"
              >
                <Image source={{ uri: photoUri }} style={styles.thumbnailImage} />
                <View style={styles.thumbnailOverlay}>
                  <Text style={styles.thumbnailLabel}>View Bill</Text>
                </View>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.divider} />

          {/* Running Balance Row */}
          <View style={styles.runningBalRow}>
            <Text style={styles.runningBalLabel}>Running Balance</Text>
            <Text style={styles.runningBalValue} testID="entry-details-running-balance">
              {formattedRunningBalance}
            </Text>
          </View>

          <View style={styles.divider} />

          {/* Edit Entry Action Link */}
          {!isReversed ? (
            <TouchableOpacity
              onPress={handleEdit}
              style={styles.editBtn}
              activeOpacity={0.7}
              testID="entry-details-edit-btn"
            >
              <Pencil size={16} color="#0D52BA" />
              <Text style={styles.editBtnText}>EDIT ENTRY</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.editDisabledWrap}>
              <Text style={styles.editDisabledText}>Reversed entries cannot be edited</Text>
            </View>
          )}
        </View>

        {/* SMS Status Card */}
        <View style={styles.infoCard}>
          <View style={styles.smsHeaderRow}>
            <MessageSquare size={18} color={colors.statusCredit} />
            <Text style={styles.smsStatusTitle}>SMS sent</Text>
          </View>
          <View style={styles.smsTextBox}>
            <Text style={styles.smsTextContent}>{smsText}</Text>
          </View>
        </View>

        {/* Backup Status Card */}
        <View style={styles.backupCard}>
          <Cloud size={18} color="#64748B" />
          <Text style={styles.backupText}>Entry is backed up</Text>
        </View>

        {/* 100% Safe and Secure Badge */}
        <View style={styles.securityBadge}>
          <ShieldCheck size={26} color={colors.statusCredit} />
          <Text style={styles.securityText}>100% Safe and Secure</Text>
        </View>
      </ScrollView>

      {/* Sticky Bottom Actions */}
      <View style={[styles.bottomActionBar, { paddingBottom: Math.max(insets.bottom, 12) + 6 }]}>
        <TouchableOpacity
          style={[styles.deleteBtn, (isReversed || deleting) && styles.disabledBtn]}
          onPress={handleDelete}
          activeOpacity={0.8}
          disabled={isReversed || deleting}
          testID="entry-details-delete-btn"
        >
          <Trash2 size={18} color={colors.statusDebit} />
          <Text style={styles.deleteBtnText}>DELETE</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.shareBtn}
          onPress={handleShare}
          activeOpacity={0.85}
          testID="entry-details-share-btn"
        >
          <Share2 size={18} color="#FFFFFF" />
          <Text style={styles.shareBtnText}>SHARE</Text>
        </TouchableOpacity>
      </View>

      {/* Image Zoom Modal */}
      <Modal
        visible={photoModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setPhotoModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalHeader, { paddingTop: insets.top + 10 }]}>
            <Text style={styles.modalTitle}>Attached Bill</Text>
            <TouchableOpacity
              onPress={() => setPhotoModalVisible(false)}
              style={styles.modalCloseBtn}
            >
              <X size={26} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          {photoUri && (
            <Image source={{ uri: photoUri }} style={styles.fullImage} resizeMode="contain" />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
  },
  loadingText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: '#64748B',
    marginTop: spacing.sm,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  errorText: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  retryBtn: {
    backgroundColor: '#0D52BA',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
  },
  retryBtnText: {
    fontFamily: 'Segoe UI',
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  header: {
    backgroundColor: '#0D52BA',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  backBtn: {
    padding: spacing.xs,
    marginRight: spacing.sm,
  },
  headerTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.md,
  },
  reversedBanner: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#F87171',
    borderRadius: radii.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    alignItems: 'center',
  },
  reversedBannerText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: colors.statusDebit,
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.md,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    marginBottom: spacing.md,
  },
  partyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.sm,
  },
  avatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: '#0D52BA',
  },
  partyMeta: {
    flex: 1,
  },
  partyName: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  dateTimeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  amountWrap: {
    alignItems: 'flex-end',
  },
  amountText: {
    fontFamily: 'Segoe UI',
    fontSize: 22,
    fontWeight: '800',
  },
  entryTypeCaption: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: spacing.md,
  },
  detailsSection: {
    paddingVertical: 2,
  },
  sectionCaption: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#64748B',
    marginBottom: 4,
  },
  detailsText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: '#0F172A',
    lineHeight: 20,
  },
  thumbnailWrap: {
    marginTop: spacing.sm,
    width: 88,
    height: 88,
    borderRadius: radii.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    position: 'relative',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  thumbnailOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingVertical: 2,
    alignItems: 'center',
  },
  thumbnailLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  runningBalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  runningBalLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  runningBalValue: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  editBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    gap: 6,
  },
  editBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: '#0D52BA',
    letterSpacing: 0.5,
  },
  editDisabledWrap: {
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  editDisabledText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  smsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: spacing.xs,
  },
  smsStatusTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.statusCredit,
  },
  smsTextBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: radii.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 4,
  },
  smsTextContent: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
  },
  backupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  backupText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  securityBadge: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.md,
  },
  securityText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.statusCredit,
  },
  bottomActionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: spacing.md,
  },
  deleteBtn: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.statusDebit,
    borderRadius: radii.md,
    gap: 6,
    backgroundColor: '#FFFFFF',
  },
  deleteBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.statusDebit,
  },
  disabledBtn: {
    opacity: 0.4,
  },
  shareBtn: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0D52BA',
    borderRadius: radii.md,
    gap: 6,
  },
  shareBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    zIndex: 10,
  },
  modalTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalCloseBtn: {
    padding: spacing.xs,
  },
  fullImage: {
    width: '90%',
    height: '75%',
  },
});
