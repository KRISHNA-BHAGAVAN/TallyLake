import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Linking,
  Alert,
  Modal,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Phone,
  MessageSquare,
  Mail,
  QrCode,
  Building2,
  Paperclip,
  X,
} from 'lucide-react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'react-native-qrcode-svg';
import { useAuth } from '../../../auth/auth-context';
import {
  getLocalCustomerById,
  getLocalLedger,
  getLocalCustomers,
  reverseLocalLedgerEntry,
} from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { ReportOptionsModal } from '../../../components/ReportOptionsModal';
import { colors, radii, spacing } from '../../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  calculateCustomerBalance,
  calculateRunningBalances,
  formatINR,
  buildReminderMessage,
  buildWhatsAppUrl,
  buildSmsUrl,
  buildUpiUri,
} from '@tally-lake/core';
import { Customer, LedgerEntry } from '@tally-lake/contracts';

function formatDateGroup(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const dMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (nowMidnight.getTime() - dMidnight.getTime()) / (1000 * 60 * 60 * 24)
  );

  const day = d.getDate();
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

  if (diffDays === 0) {
    return 'Today';
  } else if (diffDays === 1) {
    return 'Yesterday';
  } else if (diffDays > 1) {
    return `${dateFormatted} · ${diffDays} days ago`;
  }
  return dateFormatted;
}

function formatDateKey(dateStr: string): string {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatEntryTime(dateStr: string): string {
  const d = new Date(dateStr);
  const day = d.getDate();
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
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${day} ${month} ${year} · ${time}`;
}

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { business } = useAuth();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [parentCustomer, setParentCustomer] = useState<Customer | null>(null);
  const [subCustomers, setSubCustomers] = useState<Customer[]>([]);
  const isParent = subCustomers.length > 0;
  const isSubCustomer = !!customer?.parentCustomerId;

  const [entries, setEntries] = useState<any[]>([]);
  const [balance, setBalance] = useState<any>(null);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!id) return;
    try {
      const cust = await getLocalCustomerById(id);
      setCustomer(cust);

      if (cust?.parentCustomerId) {
        const pCust = await getLocalCustomerById(cust.parentCustomerId);
        setParentCustomer(pCust);
      } else {
        setParentCustomer(null);
      }

      const allCusts = await getLocalCustomers(business?.id || '');
      const children = allCusts.filter((c: any) => c.parentCustomerId === id);
      setSubCustomers(children);

      const rawEntries = await getLocalLedger(id);
      const bal = calculateCustomerBalance(rawEntries);
      const running = calculateRunningBalances(rawEntries);
      setBalance(bal);
      setEntries(running.reverse()); // Show newest first
    } catch (err) {
      console.error('Failed to load ledger:', err);
    }
  }, [id, business?.id]);

  useFocusEffect(
    useCallback(() => {
      loadLedger();
    }, [loadLedger])
  );

  const handleCallCustomer = () => {
    if (customer?.phone) {
      Linking.openURL(`tel:${customer.phone}`);
    } else {
      Alert.alert(t('common.error'), 'Customer phone number is not available.');
    }
  };

  const handleWhatsAppReminder = async () => {
    if (!customer?.phone) {
      Alert.alert(t('common.error'), 'Customer phone number is not available.');
      return;
    }
    const message = buildReminderMessage({
      businessName: business?.name || 'Our Business',
      customerName: customer.name,
      amountMinor: Math.max(0, balance?.netBalanceMinor || 0),
      upiId: business?.upiId || null,
      locale: i18n.language as 'en' | 'te',
    });
    const url = buildWhatsAppUrl(customer.phone, message);
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(t('common.error'), 'Could not open WhatsApp. Ensure it is installed.');
    }
  };

  const handleSmsReminder = async () => {
    if (!customer?.phone) {
      Alert.alert(t('common.error'), 'Customer phone number is not available.');
      return;
    }
    const message = buildReminderMessage({
      businessName: business?.name || 'Our Business',
      customerName: customer.name,
      amountMinor: Math.max(0, balance?.netBalanceMinor || 0),
      upiId: business?.upiId || null,
      locale: i18n.language as 'en' | 'te',
    });
    const url = buildSmsUrl(customer.phone, message);
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(t('common.error'), 'Could not open SMS app.');
    }
  };

  const handleSharePdf = async () => {
    if (!customer) return;

    const html = `
      <html>
        <head>
          <style>
            body { font-family: sans-serif; padding: 24px; color: #0A0B0D; }
            h1 { color: #0D52BA; margin-bottom: 4px; }
            .header { border-bottom: 2px solid #E5E7EB; padding-bottom: 12px; margin-bottom: 16px; }
            .meta { font-size: 14px; color: #5B616E; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; }
            th { background-color: #F3F4F6; text-align: left; padding: 8px; font-size: 12px; }
            td { border-bottom: 1px solid #E5E7EB; padding: 8px; font-size: 13px; }
            .amount { text-align: right; }
            .debit { color: #B91C1C; }
            .credit { color: #047857; }
            .total-row { font-weight: bold; background-color: #EEF3FF; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${business?.name || 'Tally Lake Ledger'}</h1>
            <div class="meta">Customer: <b>${customer.name}</b> (${customer.phone || 'No phone'})</div>
            <div class="meta">Report Date: ${new Date().toLocaleDateString()}</div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th class="amount">You Gave</th>
                <th class="amount">You Got</th>
                <th class="amount">Balance</th>
              </tr>
            </thead>
            <tbody>
              ${entries
                .map(
                  (e) => `
                <tr>
                  <td>${new Date(e.occurredAt).toLocaleDateString()}</td>
                  <td>${e.description || e.entryType}</td>
                  <td class="amount debit">${e.entryType === 'YOU_GAVE' ? formatINR(e.amountMinor) : '-'}</td>
                  <td class="amount credit">${e.entryType === 'YOU_GOT' ? formatINR(e.amountMinor) : '-'}</td>
                  <td class="amount"><b>${formatINR(e.runningBalanceMinor)}</b></td>
                </tr>
              `
                )
                .join('')}
              <tr class="total-row">
                <td colspan="4">Net Closing Balance Due</td>
                <td class="amount">${formatINR(balance?.netBalanceMinor || 0)}</td>
              </tr>
            </tbody>
          </table>
        </body>
      </html>
    `;

    try {
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri);
    } catch {
      Alert.alert(t('common.error'), 'Failed to generate PDF statement.');
    }
  };

  const handleReverseEntry = (entry: LedgerEntry) => {
    if (entry.status === 'REVERSED') return;
    Alert.alert(t('ledger.reverse'), 'Are you sure you want to reverse this entry?', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.confirm'),
        style: 'destructive',
        onPress: async () => {
          await reverseLocalLedgerEntry(entry.id, 'User reversed');
          loadLedger();
        },
      },
    ]);
  };

  const upiUri = buildUpiUri({
    upiId: business?.upiId || 'test@upi',
    payeeName: business?.name || 'Tally Lake',
    amountMinor: Math.max(0, balance?.netBalanceMinor || 0),
    transactionNote: `Payment from ${customer?.name}`,
  });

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
            >
              <ArrowLeft size={22} color="#FFFFFF" strokeWidth={2.2} />
            </TouchableOpacity>

            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>
                {customer?.name ? customer.name.charAt(0).toUpperCase() : 'C'}
              </Text>
            </View>

            <View style={styles.customerMeta}>
              <View style={styles.nameRow}>
                <Text style={styles.customerTitle} numberOfLines={1}>
                  {customer?.name || 'Customer'}
                </Text>
                <View style={styles.typeBadge}>
                  <Text style={styles.typeBadgeText}>Customer</Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => router.push(`/customers/${id}/profile`)}
                activeOpacity={0.7}
              >
                <Text style={styles.settingsLinkText}>View settings</Text>
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            onPress={handleCallCustomer}
            style={styles.callButton}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Phone size={20} color="#FFFFFF" strokeWidth={2.2} />
          </TouchableOpacity>
        </View>

        {/* Floating Balance Summary Card */}
        <View style={styles.balanceSummaryCard}>
          <Text style={styles.balanceSummaryLabel}>
            {balance?.netBalanceMinor < 0
              ? 'You will give'
              : balance?.netBalanceMinor > 0
                ? 'You will get'
                : 'Settled up'}
          </Text>
          <Text
            style={[
              styles.balanceSummaryAmount,
              {
                color:
                  balance?.netBalanceMinor < 0
                    ? colors.statusCredit
                    : balance?.netBalanceMinor > 0
                      ? colors.statusDebit
                      : colors.textSecondary,
              },
            ]}
          >
            {formatINR(Math.abs(balance?.netBalanceMinor || 0))}
          </Text>
        </View>
      </View>

      {/* 2. Action Bar (Quick Tools: Report, Reminder, SMS) */}
      <View style={styles.toolsBar}>
        <TouchableOpacity
          style={styles.toolItem}
          onPress={() => setReportModalVisible(true)}
          activeOpacity={0.7}
          testID="customer-report-btn"
        >
          <View style={styles.pdfIconBadge}>
            <Text style={styles.pdfIconText}>PDF</Text>
          </View>
          <Text style={styles.toolLabel}>Report</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.toolItem}
          onPress={handleWhatsAppReminder}
          activeOpacity={0.7}
        >
          <MessageSquare size={22} color="#64748B" strokeWidth={1.8} />
          <Text style={styles.toolLabel}>Reminder</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.toolItem} onPress={handleSmsReminder} activeOpacity={0.7}>
          <Mail size={22} color="#64748B" strokeWidth={1.8} />
          <Text style={styles.toolLabel}>SMS</Text>
        </TouchableOpacity>
      </View>

      {/* Branch Banner if Applicable */}
      {isSubCustomer && parentCustomer && (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.push(`/customers/${parentCustomer.id}`)}
          style={styles.parentBannerInteractive}
        >
          <Building2
            size={14}
            color={colors.brandPrimary}
            strokeWidth={2}
            style={{ marginRight: 6 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.parentBannerText}>
              Branch Account of{' '}
              <Text style={{ fontWeight: '700', color: colors.brandPrimary }}>
                {parentCustomer.name}
              </Text>
            </Text>
            <Text style={styles.parentBannerSubText}>Tap to view parent account →</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Parent Account Consolidated Summary Card if Applicable */}
      {isParent && (
        <Card style={styles.parentConsolidatedCard}>
          <View style={styles.parentHeaderRow}>
            <View style={styles.parentBadgeLarge}>
              <Building2
                size={14}
                color={colors.brandPrimary}
                strokeWidth={2}
                style={{ marginRight: 4 }}
              />
              <Text style={styles.parentBadgeLargeText}>
                Parent Account ({subCustomers.length} Branches)
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push(`/customers/create?parentId=${id}`)}
              style={styles.addBranchBtn}
              activeOpacity={0.7}
            >
              <Text style={styles.addBranchBtnText}>+ Add Branch</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            onPress={() => router.push(`/customers/${id}/consolidated`)}
            style={styles.viewConsolidatedBtn}
            activeOpacity={0.8}
          >
            <Text style={styles.viewConsolidatedBtnText}>
              View Consolidated Summary & Allocations →
            </Text>
          </TouchableOpacity>
        </Card>
      )}

      {/* 3. Column Header Bar */}
      <View style={styles.tableHeaderRow}>
        <View style={styles.tableHeaderLeft}>
          <Text style={styles.tableHeaderTextLeft}>ENTRIES</Text>
        </View>
        <View style={styles.tableHeaderRight}>
          <View style={styles.tableHeaderCol}>
            <Text style={styles.tableHeaderTextGave}>YOU GAVE</Text>
          </View>
          <View style={styles.tableHeaderCol}>
            <Text style={styles.tableHeaderTextGot}>YOU GOT</Text>
          </View>
        </View>
      </View>

      {/* 4. Double-Entry Transactions FlatList */}
      <FlatList
        data={entries}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, { paddingBottom: 100 + insets.bottom }]}
        renderItem={({ item, index }) => {
          const isGave = item.entryType === 'YOU_GAVE';
          const isGot = item.entryType === 'YOU_GOT';
          const isReversed = item.status === 'REVERSED';

          const showDateGroup =
            index === 0 ||
            formatDateKey(item.occurredAt) !== formatDateKey(entries[index - 1].occurredAt);

          return (
            <View key={item.id}>
              {showDateGroup && (
                <View style={styles.dateGroupContainer}>
                  <Text style={styles.dateGroupText}>{formatDateGroup(item.occurredAt)}</Text>
                </View>
              )}

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() =>
                  router.push(`/(tabs)/entries/${item.id}?partyType=CUSTOMER&partyId=${id}`)
                }
                onLongPress={() => handleReverseEntry(item)}
                style={[styles.entryCard, isReversed && styles.reversedCard]}
                testID={`customer-entry-row-${item.id}`}
              >
                {/* Left 54%: Date, Balance, Description */}
                <View style={styles.entryLeft}>
                  <Text style={styles.entryDateTime}>{formatEntryTime(item.occurredAt)}</Text>

                  <View
                    style={[
                      styles.balBadge,
                      {
                        backgroundColor:
                          item.runningBalanceMinor < 0
                            ? colors.statusCreditSoft // statusCredit balance
                            : item.runningBalanceMinor > 0
                              ? colors.statusDebitSoft // statusDebit balance
                              : '#F1F5F9',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.balBadgeText,
                        {
                          color:
                            item.runningBalanceMinor < 0
                              ? colors.statusCredit
                              : item.runningBalanceMinor > 0
                                ? colors.statusDebit
                                : colors.textSecondary,
                        },
                      ]}
                    >
                      Bal. {formatINR(Math.abs(item.runningBalanceMinor))}
                    </Text>
                  </View>

                  <View style={styles.descRow}>
                    {item.description ? (
                      <View style={styles.descTag}>
                        <Text style={styles.descTagText} numberOfLines={1}>
                          {item.description}
                        </Text>
                      </View>
                    ) : null}
                    {item.attachmentUri ? <Paperclip size={12} color="#64748B" /> : null}
                    {isReversed && (
                      <Text style={styles.reversedBadge}>
                        REVERSED ({item.reversalReason || 'Cancelled'})
                      </Text>
                    )}
                  </View>
                </View>

                {/* Right 46%: YOU GAVE / YOU GOT Double Entry Columns */}
                <View style={styles.entryRight}>
                  {/* YOU GAVE column */}
                  <View style={[styles.colCell, isGave && styles.gaveColCell]}>
                    {isGave && (
                      <Text style={[styles.amountGaveText, isReversed && styles.strikethroughText]}>
                        {formatINR(item.amountMinor)}
                      </Text>
                    )}
                  </View>

                  <View style={styles.columnDivider} />

                  {/* YOU GOT column */}
                  <View style={[styles.colCell, isGot && styles.gotColCell]}>
                    {isGot && (
                      <Text style={[styles.amountGotText, isReversed && styles.strikethroughText]}>
                        {formatINR(item.amountMinor)}
                      </Text>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            </View>
          );
        }}
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No transactions yet. Add your first entry below.</Text>
          </Card>
        }
      />

      {/* 5. Fixed Bottom Double-Entry CTAs: YOU GAVE / YOU GOT */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <TouchableOpacity
          style={[styles.bottomBtn, { backgroundColor: colors.statusDebit }]}
          activeOpacity={0.85}
          onPress={() => router.push(`/customers/${id}/transaction?type=YOU_GAVE`)}
        >
          <Text style={styles.bottomBtnText}>YOU GAVE ₹</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.bottomBtn, { backgroundColor: colors.statusCredit }]}
          activeOpacity={0.85}
          onPress={() => router.push(`/customers/${id}/transaction?type=YOU_GOT`)}
        >
          <Text style={styles.bottomBtnText}>YOU GOT ₹</Text>
        </TouchableOpacity>
      </View>

      {/* Customer Settings & Profile Modal */}
      <Modal visible={settingsModalVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <Card style={styles.settingsCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.settingsModalTitle}>{customer?.name || 'Customer'}</Text>
              <TouchableOpacity
                onPress={() => setSettingsModalVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <View style={styles.settingsItem}>
              <Text style={styles.settingsItemLabel}>Phone Number</Text>
              <Text style={styles.settingsItemValue}>{customer?.phone || 'Not provided'}</Text>
            </View>

            {customer?.address && (
              <View style={styles.settingsItem}>
                <Text style={styles.settingsItemLabel}>Address</Text>
                <Text style={styles.settingsItemValue}>{customer.address}</Text>
              </View>
            )}

            <View style={styles.settingsActions}>
              <Button
                title="Hierarchy & Branches"
                variant="outline"
                onPress={() => {
                  setSettingsModalVisible(false);
                  router.push(`/customers/${id}/convert`);
                }}
                style={{ marginBottom: spacing.sm }}
              />
              <Button
                title="Show UPI QR Code"
                variant="outline"
                onPress={() => {
                  setSettingsModalVisible(false);
                  setQrModalVisible(true);
                }}
                style={{ marginBottom: spacing.sm }}
              />
              <Button
                title={t('common.cancel')}
                variant="secondary"
                onPress={() => setSettingsModalVisible(false)}
              />
            </View>
          </Card>
        </View>
      </Modal>

      {/* UPI QR Modal */}
      <Modal visible={qrModalVisible} transparent animationType="fade">
        <View style={styles.modalBg}>
          <Card style={styles.qrCard}>
            <Text style={styles.qrTitle}>Scan to Pay via UPI</Text>
            <Text style={styles.qrSubtitle}>{business?.name || 'Tally Lake'}</Text>
            <View style={styles.qrCodeBox}>
              <QRCode value={upiUri} size={200} />
            </View>
            <Text style={styles.qrAmount}>Amount: {formatINR(balance?.netBalanceMinor || 0)}</Text>
            <Text style={styles.qrUpiId}>UPI ID: {business?.upiId || 'Configure in settings'}</Text>
            <Button
              title={t('common.cancel')}
              variant="outline"
              onPress={() => setQrModalVisible(false)}
              style={{ marginTop: spacing.md }}
            />
          </Card>
        </View>
      </Modal>

      {/* Report Options & Filters Modal */}
      <ReportOptionsModal
        visible={reportModalVisible}
        onClose={() => setReportModalVisible(false)}
        party={customer}
        partyType="CUSTOMER"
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
    backgroundColor: '#F8FAFC',
  },
  headerContainer: {
    backgroundColor: '#0D52BA',
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  navLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  backButton: {
    marginRight: 10,
    padding: 2,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  customerMeta: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  customerTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    maxWidth: '70%',
  },
  typeBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 8,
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
  },
  callButton: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  balanceSummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  balanceSummaryLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  balanceSummaryAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
  },
  toolsBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  toolItem: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 70,
  },
  pdfIconBadge: {
    width: 24,
    height: 24,
    borderWidth: 1.5,
    borderColor: '#0D52BA',
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfIconText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '800',
    color: '#0D52BA',
  },
  toolLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
    marginTop: 4,
  },
  parentBannerInteractive: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandSoft,
    paddingHorizontal: 16,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  parentBannerText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textPrimary,
  },
  parentBannerSubText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.brandPrimary,
    marginTop: 2,
  },
  parentConsolidatedCard: {
    marginHorizontal: 16,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    padding: spacing.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
  },
  parentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  parentBadgeLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.xs,
  },
  parentBadgeLargeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  addBranchBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  addBranchBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.brandPrimary,
  },
  viewConsolidatedBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandPrimary,
    paddingVertical: 10,
    borderRadius: radii.sm,
    marginTop: spacing.xs,
  },
  viewConsolidatedBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    alignItems: 'center',
  },
  tableHeaderLeft: {
    flex: 1,
  },
  tableHeaderTextLeft: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  tableHeaderRight: {
    width: '46%',
    flexDirection: 'row',
  },
  tableHeaderCol: {
    flex: 1,
    alignItems: 'center',
  },
  tableHeaderTextGave: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.statusDebit,
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  tableHeaderTextGot: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.statusCredit,
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  dateGroupContainer: {
    alignItems: 'center',
    marginVertical: 8,
  },
  dateGroupText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  list: {
    paddingTop: 4,
    paddingBottom: 100,
  },
  entryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    marginHorizontal: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    overflow: 'hidden',
    minHeight: 74,
  },
  reversedCard: {
    opacity: 0.5,
    backgroundColor: '#F8FAFC',
  },
  entryLeft: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  entryDateTime: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  balBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
  },
  balBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
  },
  descRow: {
    marginTop: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  descTag: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    maxWidth: '85%',
  },
  descTagText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#475569',
    fontWeight: '500',
  },
  reversedBadge: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusDebit,
    fontWeight: '700',
    marginLeft: 4,
  },
  entryRight: {
    width: '46%',
    flexDirection: 'row',
    borderLeftWidth: 1,
    borderLeftColor: '#F1F5F9',
  },
  colCell: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    backgroundColor: '#FFFFFF',
  },
  gaveColCell: {
    backgroundColor: colors.statusDebitSoft, // You Gave debit column
  },
  gotColCell: {
    backgroundColor: colors.statusCreditSoft, // You Got credit column
  },
  columnDivider: {
    width: 1,
    backgroundColor: '#F1F5F9',
  },
  amountGaveText: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: colors.statusDebit,
    textAlign: 'center',
  },
  amountGotText: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: colors.statusCredit,
    textAlign: 'center',
  },
  strikethroughText: {
    textDecorationLine: 'line-through',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 12,
  },
  bottomBtn: {
    flex: 1,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  emptyCard: {
    alignItems: 'center',
    padding: spacing.xl,
    marginHorizontal: 16,
    marginTop: 20,
  },
  emptyText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  settingsCard: {
    width: '90%',
    padding: spacing.lg,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 8,
  },
  settingsModalTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  settingsItem: {
    marginBottom: spacing.sm,
  },
  settingsItemLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#64748B',
  },
  settingsItemValue: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    marginTop: 2,
  },
  settingsActions: {
    marginTop: spacing.md,
  },
  qrCard: {
    width: '90%',
    alignItems: 'center',
    padding: spacing.xl,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
  },
  qrTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  qrSubtitle: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: '#64748B',
    marginBottom: spacing.md,
  },
  qrCodeBox: {
    padding: spacing.md,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: spacing.md,
  },
  qrAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  qrUpiId: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
  },
});
