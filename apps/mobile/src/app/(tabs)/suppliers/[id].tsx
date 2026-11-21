import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  Linking,
  Share,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Phone,
  MessageSquare,
  Share2,
  Paperclip,
  MapPin,
  ChevronRight,
} from 'lucide-react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useAuth } from '../../../auth/auth-context';
import {
  getLocalSupplierById,
  getLocalSupplierLedger,
  reverseLocalSupplierLedgerEntry,
} from '../../../db/local-queries';
import { ReportOptionsModal } from '../../../components/ReportOptionsModal';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import {
  formatINR,
  calculateSupplierBalance,
  calculateSupplierRunningBalances,
} from '@tally-lake/core';
import type { SupplierLedgerEntry, Supplier } from '@tally-lake/contracts';
import type { SupplierBalanceSummary, SupplierEntryWithRunningBalance } from '@tally-lake/core';

function formatDateHeader(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const dMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (nowMidnight.getTime() - dMidnight.getTime()) / (1000 * 60 * 60 * 24)
  );

  const day = String(d.getDate()).padStart(2, '0');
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
  const month = months[d.getMonth()];
  const year = String(d.getFullYear()).slice(-2);
  const dateFormatted = `${day} ${month} ${year}`;

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 14) return `${dateFormatted} · ${diffDays} days ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  return `${dateFormatted} · ${diffWeeks} ${diffWeeks === 1 ? 'week' : 'weeks'} ago`;
}

function formatDateKey(dateStr: string): string {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatEntryTime(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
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
  const month = months[d.getMonth()];
  const year = String(d.getFullYear()).slice(-2);

  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const timeFormatted = `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;

  return `${day} ${month} ${year} · ${timeFormatted}`;
}

export default function InsideSupplierScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [entries, setEntries] = useState<SupplierEntryWithRunningBalance[]>([]);
  const [balance, setBalance] = useState<SupplierBalanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [reportModalVisible, setReportModalVisible] = useState(false);

  const loadSupplierData = useCallback(async () => {
    if (!id) return;
    try {
      const sup = await getLocalSupplierById(id);
      setSupplier(sup);
      const rawEntries = await getLocalSupplierLedger(id);
      const computedBalance = calculateSupplierBalance(rawEntries);
      setBalance(computedBalance);
      const running = calculateSupplierRunningBalances(rawEntries);
      setEntries(running);
    } catch (err) {
      console.error('Failed to load supplier ledger:', err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadSupplierData();
    }, [loadSupplierData])
  );

  const handleCall = () => {
    if (!supplier?.phone) {
      Alert.alert('Phone not available', 'No phone number recorded for this supplier.');
      return;
    }
    const clean = supplier.phone.replace(/[^\d+]/g, '');
    Linking.openURL(`tel:${clean}`);
  };

  const handleWhatsApp = () => {
    if (!supplier?.phone) {
      Alert.alert('Phone not available', 'No phone number recorded for this supplier.');
      return;
    }
    const clean = supplier.phone.replace(/[^\d]/g, '');
    Linking.openURL(`whatsapp://send?phone=${clean}`);
  };

  const handleShareBusinessCard = async () => {
    if (!supplier) return;
    const cardText = [
      `💼 Supplier Contact: ${supplier.name}`,
      supplier.phone ? `📞 Phone: ${supplier.phone}` : null,
      supplier.address ? `📍 Address: ${supplier.address}` : null,
      supplier.gstin ? `🏛️ GSTIN: ${supplier.gstin}` : null,
      balance
        ? `📊 Net Balance: ${formatINR(Math.abs(balance.netBalanceMinor))} (${balance.balanceType === 'ADVANCE' ? 'You will get' : 'You will give'})`
        : null,
      `Recorded via ${business?.name || 'Tally Lake'}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await Share.share({ message: cardText });
    } catch (e) {
      console.error('Failed to share business card:', e);
    }
  };

  const handleSharePdf = async () => {
    if (!supplier) return;
    const isAdvance = (balance?.netBalanceMinor || 0) < 0;
    const balanceLabel = isAdvance ? 'You will get (Advance)' : 'You will give (Payable)';

    const rowsHtml = entries
      .map((entry, idx) => {
        const isGave =
          entry.entryType === 'YOU_GAVE' ||
          (entry.entryType === 'OPENING_BALANCE' && entry.openingBalanceType === 'YOU_GAVE');
        const isGot =
          entry.entryType === 'YOU_GOT' ||
          (entry.entryType === 'OPENING_BALANCE' && entry.openingBalanceType !== 'YOU_GAVE');
        const isReversed = entry.status === 'REVERSED';

        return `
          <tr style="${isReversed ? 'text-decoration: line-through; color: #94A3B8;' : ''}">
            <td style="padding: 8px; border-bottom: 1px solid #E2E8F0;">${idx + 1}</td>
            <td style="padding: 8px; border-bottom: 1px solid #E2E8F0;">${formatEntryTime(entry.occurredAt)}</td>
            <td style="padding: 8px; border-bottom: 1px solid #E2E8F0;">
              ${entry.description || (entry.entryType === 'OPENING_BALANCE' ? 'Opening Balance' : 'Transaction')}
              ${isReversed ? ' <strong>(REVERSED)</strong>' : ''}
            </td>
            <td style="padding: 8px; border-bottom: 1px solid #E2E8F0; text-align: right; color: #DC2626; font-weight: 600;">
              ${isGave && !isReversed ? formatINR(entry.amountMinor) : '-'}
            </td>
            <td style="padding: 8px; border-bottom: 1px solid #E2E8F0; text-align: right; color: #16A34A; font-weight: 600;">
              ${isGot && !isReversed ? formatINR(entry.amountMinor) : '-'}
            </td>
            <td style="padding: 8px; border-bottom: 1px solid #E2E8F0; text-align: right; font-weight: 700;">
              ${formatINR(Math.abs(entry.runningBalanceMinor))}
            </td>
          </tr>
        `;
      })
      .join('');

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Supplier Statement - ${supplier.name}</title>
          <style>
            body { font-family: -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 24px; color: #0F172A; }
            .header { border-bottom: 2px solid #0052FF; padding-bottom: 16px; margin-bottom: 20px; }
            .biz-name { font-size: 22px; font-weight: bold; color: #0052FF; }
            .party-box { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 12px; margin-bottom: 20px; }
            .summary-box { display: flex; justify-content: space-between; margin-bottom: 20px; background: #EFF6FF; padding: 12px; border-radius: 8px; }
            table { width: 100%; border-collapse: collapse; font-size: 13px; }
            th { background: #F1F5F9; padding: 8px; text-align: left; border-bottom: 2px solid #CBD5E1; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="biz-name">${business?.name || 'Tally Lake'}</div>
            <div style="font-size: 13px; color: #64748B;">Supplier Account Statement · ${new Date().toLocaleDateString('en-IN')}</div>
          </div>
          <div class="party-box">
            <div style="font-size: 16px; font-weight: 700;">${supplier.name}</div>
            ${supplier.phone ? `<div>Phone: ${supplier.phone}</div>` : ''}
            ${supplier.address ? `<div>Address: ${supplier.address}</div>` : ''}
            ${supplier.gstin ? `<div>GSTIN: ${supplier.gstin}</div>` : ''}
          </div>
          <div class="summary-box">
            <div><strong>${balanceLabel}</strong></div>
            <div style="font-size: 18px; font-weight: 800; color: ${isAdvance ? '#DC2626' : '#16A34A'};">
              ${formatINR(Math.abs(balance?.netBalanceMinor || 0))}
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Date</th>
                <th>Details</th>
                <th style="text-align: right;">You Gave (₹)</th>
                <th style="text-align: right;">You Got (₹)</th>
                <th style="text-align: right;">Balance (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </body>
      </html>
    `;

    try {
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri);
    } catch {
      Alert.alert('Report Error', 'Failed to generate PDF statement.');
    }
  };

  const handleReverseEntry = (entry: SupplierLedgerEntry) => {
    if (entry.status === 'REVERSED') return;
    Alert.alert('Reverse Entry', 'Are you sure you want to reverse this transaction entry?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reverse',
        style: 'destructive',
        onPress: async () => {
          await reverseLocalSupplierLedgerEntry(entry.id, 'User manual reversal');
          loadSupplierData();
        },
      },
    ]);
  };

  // Chronological display with newest at bottom or top?
  // In Khatabook, entries display chronologically down the screen
  const reversedChronological = [...entries].reverse();

  // Balance status:
  // For supplier: netBalanceMinor < 0 = advance (Merchant paid in advance, merchant will get goods)
  // Screenshot Inside_Supplier.jpeg: Left shows "You will get" and right shows "₹ 880" in RED
  // netBalanceMinor > 0 = payable (Merchant owes supplier goods/money) -> "You will give" in GREEN
  const isAdvance = (balance?.netBalanceMinor || 0) < 0;
  const isPayable = (balance?.netBalanceMinor || 0) > 0;
  const isSettled = (balance?.netBalanceMinor || 0) === 0;

  const balanceLabel = isAdvance ? 'You will get' : isPayable ? 'You will give' : 'Settled up';
  const balanceColor = isAdvance
    ? colors.statusDebit
    : isPayable
      ? colors.statusCredit
      : colors.textSecondary;

  const initials = supplier?.name
    ? supplier.name
        .split(' ')
        .map((w) => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'S';

  return (
    <View style={styles.container}>
      {/* 1. Deep Royal Blue Header */}
      <View style={[styles.headerContainer, { paddingTop: Math.max(insets.top, 16) + spacing.xs }]}>
        <View style={styles.navRow}>
          <View style={styles.navLeft}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.backButton}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              testID="inside-supplier-back-btn"
            >
              <ArrowLeft size={22} color="#FFFFFF" strokeWidth={2.2} />
            </TouchableOpacity>

            <View style={styles.avatarCircle} testID="inside-supplier-avatar">
              <Text style={styles.avatarText}>{initials}</Text>
            </View>

            <View style={styles.supplierMeta}>
              <View style={styles.nameRow}>
                <Text style={styles.supplierTitle} numberOfLines={1} testID="inside-supplier-name">
                  {supplier?.name || 'Supplier'}
                </Text>
                <View style={styles.typeBadge}>
                  <Text style={styles.typeBadgeText}>Supplier</Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => router.push(`/suppliers/${id}/profile`)}
                activeOpacity={0.7}
                testID="inside-supplier-view-settings-link"
              >
                <Text style={styles.settingsLinkText}>View settings</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Action Icons */}
          <View style={styles.navRightActions}>
            <TouchableOpacity
              onPress={handleShareBusinessCard}
              style={styles.headerIconBtn}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              testID="inside-supplier-share-card-btn"
            >
              <Share2 size={20} color="#FFFFFF" strokeWidth={2.2} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleWhatsApp}
              style={styles.headerIconBtn}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              testID="inside-supplier-whatsapp-btn"
            >
              <MessageSquare size={20} color="#FFFFFF" strokeWidth={2.2} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleCall}
              style={styles.headerIconBtn}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              testID="inside-supplier-call-btn"
            >
              <Phone size={20} color="#FFFFFF" strokeWidth={2.2} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Address summary banner if present */}
        {supplier?.address ? (
          <View style={styles.addressSummaryRow}>
            <MapPin size={12} color="rgba(255, 255, 255, 0.8)" strokeWidth={2} />
            <Text style={styles.addressSummaryText} numberOfLines={1}>
              {supplier.address}
            </Text>
          </View>
        ) : null}

        {/* Floating Balance Summary Card */}
        <View style={styles.balanceSummaryCard} testID="inside-supplier-net-balance-card">
          <Text style={styles.balanceSummaryLabel}>{balanceLabel}</Text>
          <Text
            style={[styles.balanceSummaryAmount, { color: balanceColor }]}
            testID="inside-supplier-balance-amount"
          >
            {formatINR(Math.abs(balance?.netBalanceMinor || 0))}
          </Text>
        </View>
      </View>

      {/* 2. Quick Action Bar: Single "Report" button (matching Inside_Supplier.jpeg) */}
      <View style={styles.toolsBar}>
        <TouchableOpacity
          style={styles.toolItem}
          onPress={() => setReportModalVisible(true)}
          activeOpacity={0.7}
          testID="inside-supplier-report-btn"
        >
          <View style={styles.pdfIconBadge}>
            <Text style={styles.pdfIconText}>PDF</Text>
          </View>
          <Text style={styles.toolLabel}>Report</Text>
        </TouchableOpacity>
      </View>

      {/* 3. Ledger Entries Table Header */}
      <View style={styles.tableHeaderRow}>
        <Text style={[styles.columnHeader, styles.colEntries]}>ENTRIES</Text>
        <Text style={[styles.columnHeader, styles.colGave]}>YOU GAVE (₹)</Text>
        <Text style={[styles.columnHeader, styles.colGot]}>YOU GOT (₹)</Text>
      </View>

      {/* 4. Ledger Entries Double-Entry List */}
      <FlatList
        data={reversedChronological}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.entriesList, { paddingBottom: 110 + insets.bottom }]}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No Entries Recorded</Text>
            <Text style={styles.emptySub}>
              Use the "+ YOU GAVE" or "+ YOU GOT" buttons below to record transactions with this
              supplier.
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const isGave =
            item.entryType === 'YOU_GAVE' ||
            (item.entryType === 'OPENING_BALANCE' && item.openingBalanceType === 'YOU_GAVE');
          const isGot =
            item.entryType === 'YOU_GOT' ||
            (item.entryType === 'OPENING_BALANCE' && item.openingBalanceType !== 'YOU_GAVE');
          const isReversed = item.status === 'REVERSED';

          // Show date header if different date from previous item in reversed list
          const prevItem = reversedChronological[index - 1];
          const showDateHeader =
            !prevItem || formatDateKey(prevItem.occurredAt) !== formatDateKey(item.occurredAt);

          const runningBal = item.runningBalanceMinor;
          const runningIsAdvance = runningBal < 0;
          const runningIsPayable = runningBal > 0;
          const runningColor = runningIsAdvance
            ? colors.statusDebit
            : runningIsPayable
              ? colors.statusCredit
              : colors.textSecondary;
          const runningBg = runningIsAdvance
            ? colors.statusDebitSoft
            : runningIsPayable
              ? colors.statusCreditSoft
              : colors.bgSecondary;

          return (
            <View>
              {showDateHeader && (
                <View style={styles.dateHeaderContainer}>
                  <Text style={styles.dateHeaderText}>{formatDateHeader(item.occurredAt)}</Text>
                </View>
              )}

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() =>
                  router.push(`/(tabs)/entries/${item.id}?partyType=SUPPLIER&partyId=${id}`)
                }
                onLongPress={() => handleReverseEntry(item)}
                style={[styles.entryRow, isReversed && styles.reversedRow]}
                testID={`supplier-entry-row-${item.id}`}
              >
                {/* Left 54%: Date/Time & Balance */}
                <View style={styles.entryLeftCol}>
                  <Text style={styles.entryTimeText}>{formatEntryTime(item.occurredAt)}</Text>

                  <View style={[styles.runningBalBadge, { backgroundColor: runningBg }]}>
                    <Text style={[styles.runningBalText, { color: runningColor }]}>
                      Bal. {formatINR(Math.abs(runningBal))}
                    </Text>
                  </View>

                  {item.description ? (
                    <Text style={styles.entryNoteText} numberOfLines={1}>
                      {item.description}
                    </Text>
                  ) : null}

                  {item.attachmentUri || (item as any).attachments?.length > 2 ? (
                    <View style={styles.attachmentIndicator}>
                      <Paperclip size={12} color={colors.textSecondary} />
                      <Text style={styles.attachmentText}>Bill attached</Text>
                    </View>
                  ) : null}

                  {isReversed && (
                    <View style={styles.reversedBadge}>
                      <Text style={styles.reversedBadgeText}>REVERSED</Text>
                    </View>
                  )}
                </View>

                {/* Middle 23%: YOU GAVE */}
                <View
                  style={[
                    styles.entryAmountCell,
                    styles.colGave,
                    isGave && !isReversed && styles.gaveCellActive,
                  ]}
                >
                  {isGave && (
                    <Text
                      style={[
                        styles.entryAmountText,
                        { color: colors.statusDebit },
                        isReversed && styles.strikethroughText,
                      ]}
                      testID={`entry-gave-amount-${item.id}`}
                    >
                      {formatINR(item.amountMinor)}
                    </Text>
                  )}
                </View>

                {/* Right 23%: YOU GOT */}
                <View
                  style={[
                    styles.entryAmountCell,
                    styles.colGot,
                    isGot && !isReversed && styles.gotCellActive,
                  ]}
                >
                  {isGot && (
                    <Text
                      style={[
                        styles.entryAmountText,
                        { color: colors.statusCredit },
                        isReversed && styles.strikethroughText,
                      ]}
                      testID={`entry-got-amount-${item.id}`}
                    >
                      {formatINR(item.amountMinor)}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            </View>
          );
        }}
      />

      {/* 5. Sticky Bottom Action Buttons (+ YOU GAVE / + YOU GOT) */}
      <View
        style={[styles.stickyBottomBar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
      >
        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.bottomBtn, styles.gaveBtn]}
          onPress={() => router.push(`/suppliers/${id}/transaction?type=YOU_GAVE`)}
          testID="inside-supplier-you-gave-btn"
        >
          <Text style={styles.bottomBtnText}>+ YOU GAVE ₹</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.bottomBtn, styles.gotBtn]}
          onPress={() => router.push(`/suppliers/${id}/transaction?type=YOU_GOT`)}
          testID="inside-supplier-you-got-btn"
        >
          <Text style={styles.bottomBtnText}>+ YOU GOT ₹</Text>
        </TouchableOpacity>
      </View>

      {/* Supplier Report Options & Filters Modal */}
      <ReportOptionsModal
        visible={reportModalVisible}
        onClose={() => setReportModalVisible(false)}
        party={supplier}
        partyType="SUPPLIER"
        entries={entries}
        businessName={business?.name || 'Sri Krishna Foods'}
        businessPhone={business?.phone || '+91-9606800800'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  headerContainer: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.lg,
    paddingBottom: 24,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  navLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  backButton: {
    padding: spacing.xs,
    marginRight: spacing.xs,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  avatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  supplierMeta: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  supplierTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    maxWidth: '70%',
  },
  typeBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.xs,
  },
  typeBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  settingsLinkText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 2,
    textDecorationLine: 'underline',
  },
  navRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerIconBtn: {
    padding: spacing.xs,
  },
  addressSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  addressSummaryText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    flex: 1,
  },
  balanceSummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  balanceSummaryLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  balanceSummaryAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  toolsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  toolItem: {
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: 6,
  },
  pdfIconBadge: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.xs,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    marginBottom: 2,
  },
  pdfIconText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '800',
    color: colors.brandPrimary,
  },
  toolLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.brandPrimary,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: colors.bgSecondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  columnHeader: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  colEntries: {
    width: '54%',
  },
  colGave: {
    width: '23%',
    textAlign: 'right',
  },
  colGot: {
    width: '23%',
    textAlign: 'right',
  },
  entriesList: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  dateHeaderContainer: {
    alignItems: 'center',
    marginVertical: spacing.sm,
  },
  dateHeaderText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textMuted,
    backgroundColor: colors.bgSecondary,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  entryRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: 6,
    overflow: 'hidden',
  },
  reversedRow: {
    opacity: 0.65,
    backgroundColor: '#F8FAFC',
  },
  entryLeftCol: {
    width: '54%',
    padding: spacing.sm,
    justifyContent: 'center',
  },
  entryTimeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textPrimary,
    fontWeight: '600',
    marginBottom: 3,
  },
  runningBalBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.xs,
    marginBottom: 2,
  },
  runningBalText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
  },
  entryNoteText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  attachmentIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 2,
  },
  attachmentText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
  },
  reversedBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.statusDebitSoft,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: radii.xs,
    marginTop: 3,
  },
  reversedBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '800',
    color: colors.statusDebit,
  },
  entryAmountCell: {
    padding: spacing.sm,
    justifyContent: 'center',
    alignItems: 'flex-end',
    borderLeftWidth: 1,
    borderLeftColor: colors.borderSubtle,
  },
  gaveCellActive: {
    backgroundColor: colors.statusDebitSoft,
  },
  gotCellActive: {
    backgroundColor: colors.statusCreditSoft,
  },
  entryAmountText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
  },
  strikethroughText: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: spacing.xl,
  },
  emptyTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  emptySub: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  stickyBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  bottomBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaveBtn: {
    backgroundColor: colors.statusDebit,
  },
  gotBtn: {
    backgroundColor: colors.statusCredit,
  },
  bottomBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
