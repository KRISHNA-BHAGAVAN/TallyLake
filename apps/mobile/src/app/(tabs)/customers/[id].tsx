import React, { useState, useEffect, useCallback } from 'react';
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
  FileDown,
  Layers,
  Building2,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'react-native-qrcode-svg';
import { useAuth } from '../../../auth/auth-context';
import {
  getLocalCustomerById,
  getLocalLedger,
  reverseLocalLedgerEntry,
} from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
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

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { business } = useAuth();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [parentCustomer, setParentCustomer] = useState<Customer | null>(null);
  const [entries, setEntries] = useState<any[]>([]);
  const [balance, setBalance] = useState<any>(null);
  const [qrModalVisible, setQrModalVisible] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!id) return;
    try {
      const cust = await getLocalCustomerById(id);
      setCustomer(cust);

      if (cust?.parentCustomerId) {
        const pCust = await getLocalCustomerById(cust.parentCustomerId);
        setParentCustomer(pCust);
      }

      const rawEntries = await getLocalLedger(id);
      const bal = calculateCustomerBalance(rawEntries);
      const running = calculateRunningBalances(rawEntries);
      setBalance(bal);
      setEntries(running.reverse()); // Show newest first in table
    } catch (err) {
      console.error('Failed to load ledger:', err);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadLedger();
    }, [loadLedger])
  );

  // WhatsApp Reminder handoff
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

  // SMS Reminder handoff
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

  // Share PDF Statement
  const handleSharePdf = async () => {
    if (!customer) return;

    const html = `
      <html>
        <head>
          <style>
            body { font-family: sans-serif; padding: 24px; color: #0A0B0D; }
            h1 { color: #0052FF; margin-bottom: 4px; }
            .header { border-bottom: 2px solid #E5E7EB; padding-bottom: 12px; margin-bottom: 16px; }
            .meta { font-size: 14px; color: #5B616E; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; }
            th { background-color: #F3F4F6; text-align: left; padding: 8px; font-size: 12px; }
            td { border-bottom: 1px solid #E5E7EB; padding: 8px; font-size: 13px; }
            .amount { text-align: right; }
            .debit { color: #D92D20; }
            .credit { color: #008A4B; }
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
    } catch (err) {
      Alert.alert(t('common.error'), 'Failed to generate PDF statement.');
    }
  };

  // Reverse Entry Action
  const handleReverseEntry = (entry: LedgerEntry) => {
    if (entry.status === 'REVERSED') return;
    if (Alert.prompt) {
      Alert.prompt(t('ledger.reverse'), t('ledger.reversalReason'), async (reason) => {
        if (reason) {
          await reverseLocalLedgerEntry(entry.id, reason);
          loadLedger();
        }
      });
    } else {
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
    }
  };

  const upiUri = buildUpiUri({
    upiId: business?.upiId || 'test@upi',
    payeeName: business?.name || 'Tally Lake',
    amountMinor: Math.max(0, balance?.netBalanceMinor || 0),
    transactionNote: `Payment from ${customer?.name}`,
  });

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} activeOpacity={0.7}>
          <ArrowLeft size={18} color="#0052FF" strokeWidth={2.2} style={{ marginRight: 4 }} />
          <Text style={styles.backText}>{t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.customerName}>{customer?.name || 'Customer'}</Text>
        {customer?.phone && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
            <Phone size={12} color="#64748B" strokeWidth={2} style={{ marginRight: 4 }} />
            <Text style={styles.customerPhone}>{customer.phone}</Text>
          </View>
        )}
      </View>

      {/* Parent/Child status banner */}
      {parentCustomer && (
        <View style={styles.parentBanner}>
          <Building2 size={13} color="#0052FF" strokeWidth={2} style={{ marginRight: 6 }} />
          <Text style={styles.parentBannerText}>
            Branch of: <Text style={{ fontWeight: '700' }}>{parentCustomer.name}</Text>
          </Text>
        </View>
      )}

      {/* Consolidated view quick link */}
      <TouchableOpacity
        onPress={() => router.push(`/customers/${id}/consolidated`)}
        style={styles.consolidatedBanner}
        activeOpacity={0.7}
      >
        <Layers size={14} color="#0052FF" strokeWidth={2} style={{ marginRight: 6 }} />
        <Text style={styles.consolidatedBannerText}>
          View Consolidated Balance & Parent Allocations →
        </Text>
      </TouchableOpacity>

      {/* Balance Summary Card */}
      <View style={styles.balanceBar}>
        <View>
          <Text style={styles.balanceLabel}>
            {balance?.netBalanceMinor > 0 ? t('customers.netDue') : t('customers.advance')}
          </Text>
          <Text
            style={[
              styles.balanceValue,
              {
                color:
                  balance?.netBalanceMinor > 0
                    ? colors.statusDebit
                    : balance?.netBalanceMinor < 0
                      ? colors.statusCredit
                      : colors.textSecondary,
              },
            ]}
          >
            {formatINR(Math.abs(balance?.netBalanceMinor || 0))}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => router.push(`/customers/${id}/convert`)}
          style={styles.convertBtn}
          activeOpacity={0.7}
        >
          <Layers size={13} color="#475569" strokeWidth={2} style={{ marginRight: 4 }} />
          <Text style={styles.convertText}>Hierarchy</Text>
        </TouchableOpacity>
      </View>

      {/* Quick Action Pills: WhatsApp, SMS, UPI QR, Share PDF */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={handleWhatsAppReminder}
          style={styles.actionPill}
          activeOpacity={0.7}
        >
          <MessageSquare size={14} color="#16A34A" strokeWidth={2} style={{ marginRight: 5 }} />
          <Text style={[styles.actionPillText, { color: '#16A34A' }]}>WhatsApp</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleSmsReminder} style={styles.actionPill} activeOpacity={0.7}>
          <Mail size={14} color="#0052FF" strokeWidth={2} style={{ marginRight: 5 }} />
          <Text style={[styles.actionPillText, { color: '#0052FF' }]}>SMS</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setQrModalVisible(true)}
          style={styles.actionPill}
          activeOpacity={0.7}
        >
          <QrCode size={14} color="#0F172A" strokeWidth={2} style={{ marginRight: 5 }} />
          <Text style={styles.actionPillText}>UPI QR</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleSharePdf} style={styles.actionPill} activeOpacity={0.7}>
          <FileDown size={14} color="#475569" strokeWidth={2} style={{ marginRight: 5 }} />
          <Text style={styles.actionPillText}>{t('common.sharePdf')}</Text>
        </TouchableOpacity>
      </View>

      {/* Ledger Table */}
      <FlatList
        data={entries}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const isGave = item.entryType === 'YOU_GAVE';
          const isGot = item.entryType === 'YOU_GOT';
          const isReversed = item.status === 'REVERSED';

          return (
            <TouchableOpacity
              activeOpacity={0.8}
              onLongPress={() => handleReverseEntry(item)}
              style={[styles.entryCard, isReversed && styles.reversedCard]}
            >
              <View style={styles.entryLeft}>
                <Text style={styles.entryDate}>
                  {new Date(item.occurredAt).toLocaleDateString()}{' '}
                  {new Date(item.occurredAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
                <Text style={styles.entryDesc}>{item.description || item.entryType}</Text>
                {item.dueDate && <Text style={styles.entryDueDate}>📅 Due: {item.dueDate}</Text>}
                {isReversed && (
                  <Text style={styles.reversedBadge}>REVERSED ({item.reversalReason})</Text>
                )}
              </View>

              <View style={styles.entryRight}>
                <Text
                  style={[
                    styles.entryAmount,
                    {
                      color: isGave
                        ? colors.statusDebit
                        : isGot
                          ? colors.statusCredit
                          : colors.textPrimary,
                      textDecorationLine: isReversed ? 'line-through' : 'none',
                    },
                  ]}
                >
                  {isGave ? '+ ' : isGot ? '- ' : ''}
                  {formatINR(item.amountMinor)}
                </Text>
                <Text style={styles.runningBalText}>
                  {t('ledger.runningBalance')} {formatINR(item.runningBalanceMinor)}
                </Text>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No transactions yet. Add your first entry below.</Text>
          </Card>
        }
      />

      {/* Fixed Bottom CTA Buttons: YOU GAVE / YOU GOT */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.bottomBtn, { backgroundColor: colors.statusDebit }]}
          activeOpacity={0.8}
          onPress={() => router.push(`/customers/${id}/transaction?type=YOU_GAVE`)}
        >
          <ArrowUpRight size={18} color="#FFFFFF" strokeWidth={2.5} style={{ marginRight: 6 }} />
          <Text style={styles.bottomBtnText}>{t('ledger.youGave')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.bottomBtn, { backgroundColor: colors.statusCredit }]}
          activeOpacity={0.8}
          onPress={() => router.push(`/customers/${id}/transaction?type=YOU_GOT`)}
        >
          <ArrowDownLeft size={18} color="#FFFFFF" strokeWidth={2.5} style={{ marginRight: 6 }} />
          <Text style={styles.bottomBtnText}>{t('ledger.youGot')}</Text>
        </TouchableOpacity>
      </View>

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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
  },
  backBtn: {
    marginBottom: spacing.xs,
  },
  backText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    fontWeight: '600',
  },
  customerName: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  customerPhone: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  parentBanner: {
    backgroundColor: colors.bgSecondary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  parentBannerText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  consolidatedBanner: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  consolidatedBannerText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    fontWeight: '700',
  },
  balanceBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.bgSecondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  balanceLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  balanceValue: {
    ...typography.amountLarge,
  },
  convertBtn: {
    backgroundColor: colors.bgPrimary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
  },
  convertText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  actionPill: {
    backgroundColor: colors.bgSecondary,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
  },
  actionPillText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  list: {
    padding: spacing.lg,
    paddingBottom: 100,
  },
  entryCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.bgPrimary,
  },
  reversedCard: {
    opacity: 0.5,
    backgroundColor: colors.bgSecondary,
  },
  entryLeft: {
    flex: 1,
  },
  entryDate: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  entryDesc: {
    ...typography.bodyMedium,
    fontWeight: '600',
    color: colors.textPrimary,
    marginTop: 2,
  },
  entryDueDate: {
    ...typography.caption,
    color: colors.statusDebit,
    marginTop: 2,
  },
  reversedBadge: {
    ...typography.caption,
    color: colors.statusDebit,
    fontWeight: '700',
    marginTop: 2,
  },
  entryRight: {
    alignItems: 'flex-end',
  },
  entryAmount: {
    ...typography.bodyLarge,
    fontWeight: '800',
  },
  runningBalText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: spacing.md,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 12,
  },
  bottomBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  emptyCard: {
    alignItems: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  qrCard: {
    width: '90%',
    alignItems: 'center',
    padding: spacing.xl,
    backgroundColor: colors.bgPrimary,
  },
  qrTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  qrSubtitle: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  qrCodeBox: {
    padding: spacing.md,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.md,
  },
  qrAmount: {
    ...typography.amountMedium,
    color: colors.textPrimary,
  },
  qrUpiId: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 4,
  },
});
