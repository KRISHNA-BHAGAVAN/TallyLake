import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useAuth } from '../../../auth/auth-context';
import { getLocalInvoices } from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatINR } from '@tally-lake/core';
import { Invoice } from '@tally-lake/contracts';

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [invoice, setInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    async function load() {
      const all = await getLocalInvoices(businessId);
      const found = all.find((inv) => inv.id === id);
      if (found) setInvoice(found);
    }
    load();
  }, [id, businessId]);

  const handleSharePdf = async () => {
    if (!invoice) return;

    const html = `
      <html>
        <head>
          <style>
            body { font-family: sans-serif; padding: 24px; color: #0A0B0D; }
            h1 { color: #0052FF; margin-bottom: 4px; }
            .header { border-bottom: 2px solid #0052FF; padding-bottom: 12px; margin-bottom: 16px; }
            .meta { font-size: 14px; color: #5B616E; margin-bottom: 4px; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; }
            th { background-color: #F3F4F6; text-align: left; padding: 10px; font-size: 12px; }
            td { border-bottom: 1px solid #E5E7EB; padding: 10px; font-size: 13px; }
            .amount { text-align: right; }
            .total-card { margin-top: 24px; float: right; width: 280px; }
            .total-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; }
            .grand-row { border-top: 2px solid #0052FF; font-weight: bold; font-size: 16px; margin-top: 6px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${business?.name || 'Tax Invoice'}</h1>
            <div class="meta">Invoice No: <b>#${invoice.invoiceNumber}</b></div>
            <div class="meta">Date: ${invoice.invoiceDate}</div>
            <div class="meta">Billed To: <b>${invoice.customerName}</b> (${invoice.customerPhone || 'N/A'})</div>
            ${invoice.isGst ? `<div class="meta">GSTIN: ${business?.gstin || 'Registered Taxpayer'}</div>` : ''}
          </div>

          <table>
            <thead>
              <tr>
                <th>Description</th>
                <th class="amount">Qty</th>
                <th class="amount">Rate</th>
                ${invoice.isGst ? '<th class="amount">GST</th>' : ''}
                <th class="amount">Total</th>
              </tr>
            </thead>
            <tbody>
              ${invoice.items
                .map(
                  (item) => `
                <tr>
                  <td>${item.description}</td>
                  <td class="amount">${item.quantity} ${item.unit}</td>
                  <td class="amount">${formatINR(item.unitPriceMinor)}</td>
                  ${invoice.isGst ? `<td class="amount">${item.taxRatePercent}%</td>` : ''}
                  <td class="amount"><b>${formatINR(item.lineTotalMinor)}</b></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>

          <div class="total-card">
            <div class="total-row"><span>Subtotal:</span> <span>${formatINR(invoice.subtotalMinor)}</span></div>
            ${invoice.isGst ? `<div class="total-row"><span>GST Amount:</span> <span>${formatINR(invoice.taxTotalMinor)}</span></div>` : ''}
            <div class="total-row grand-row"><span>Grand Total:</span> <span>${formatINR(invoice.grandTotalMinor)}</span></div>
          </div>
        </body>
      </html>
    `;

    try {
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri);
    } catch {
      Alert.alert(t('common.error'), 'Failed to generate PDF.');
    }
  };

  if (!invoice) {
    return (
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) }]}>
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Bill #{invoice.invoiceNumber}</Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.xl },
        ]}
      >
        <Card>
          <Text style={styles.customerName}>{invoice.customerName}</Text>
          {invoice.customerPhone && (
            <Text style={styles.customerPhone}>📞 {invoice.customerPhone}</Text>
          )}
          <Text style={styles.date}>Date: {invoice.invoiceDate}</Text>
          <View style={styles.badgeRow}>
            <View style={styles.statusBadge}>
              <Text style={styles.statusText}>
                {invoice.isGst ? 'GST INVOICE' : 'NON-GST BILL'}
              </Text>
            </View>
          </View>
        </Card>

        {/* Line Items */}
        <Card style={{ marginTop: spacing.md }}>
          <Text style={styles.sectionTitle}>Items</Text>
          {invoice.items.map((it) => (
            <View key={it.id} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{it.description}</Text>
                <Text style={styles.itemMeta}>
                  {it.quantity} {it.unit} × {formatINR(it.unitPriceMinor)}
                  {invoice.isGst ? ` (GST ${it.taxRatePercent}%)` : ''}
                </Text>
              </View>
              <Text style={styles.itemTotal}>{formatINR(it.lineTotalMinor)}</Text>
            </View>
          ))}

          <View style={styles.divider} />
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Subtotal</Text>
            <Text style={styles.totalVal}>{formatINR(invoice.subtotalMinor)}</Text>
          </View>
          {invoice.isGst && (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>GST</Text>
              <Text style={styles.totalVal}>{formatINR(invoice.taxTotalMinor)}</Text>
            </View>
          )}
          <View style={[styles.totalRow, styles.grandRow]}>
            <Text style={styles.grandLabel}>Total Amount</Text>
            <Text style={styles.grandVal}>{formatINR(invoice.grandTotalMinor)}</Text>
          </View>
        </Card>

        <Button
          title={t('common.sharePdf')}
          variant="brand"
          onPress={handleSharePdf}
          style={{ marginTop: spacing.lg }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    marginBottom: spacing.xs,
  },
  backText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    fontWeight: '600',
  },
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  scroll: {
    padding: spacing.lg,
  },
  customerName: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  customerPhone: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
  },
  date: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  badgeRow: {
    marginTop: spacing.sm,
  },
  statusBadge: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.sm,
    alignSelf: 'flex-start',
  },
  statusText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  sectionTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  itemName: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  itemMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  itemTotal: {
    ...typography.bodyMedium,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginVertical: spacing.sm,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  totalLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
  },
  totalVal: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  grandRow: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
  },
  grandLabel: {
    ...typography.bodyLarge,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  grandVal: {
    ...typography.amountMedium,
    color: colors.brandPrimary,
  },
  loadingText: {
    textAlign: 'center',
    marginTop: spacing.xxl,
    ...typography.bodyMedium,
  },
});
