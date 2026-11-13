import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
  Switch,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../auth/auth-context';
import { getLocalCustomers, saveLocalInvoice } from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { rupeesToPaise, formatINR, computeInvoiceTotals } from '@tally-lake/core';
import { Invoice, Customer } from '@tally-lake/contracts';

interface LineItemRow {
  id: string;
  description: string;
  quantity: string;
  unitPrice: string;
  taxRatePercent: string;
}

export default function CreateInvoiceScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [isGst, setIsGst] = useState(false);
  const [postToLedger, setPostToLedger] = useState(true);

  const [items, setItems] = useState<LineItemRow[]>([
    {
      id: crypto.randomUUID(),
      description: '',
      quantity: '1',
      unitPrice: '',
      taxRatePercent: '0',
    },
  ]);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getLocalCustomers(businessId).then(setCustomers);
  }, [businessId]);

  const handleSelectCustomer = (c: Customer) => {
    setSelectedCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerPhone(c.phone || '');
  };

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        description: '',
        quantity: '1',
        unitPrice: '',
        taxRatePercent: isGst ? '18' : '0',
      },
    ]);
  };

  const updateItem = (index: number, field: keyof LineItemRow, val: string) => {
    setItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index]!, [field]: val };
      return copy;
    });
  };

  const removeItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Compute live totals
  const lineInputs = items.map((it) => ({
    quantity: parseFloat(it.quantity) || 0,
    unitPriceMinor: rupeesToPaise(parseFloat(it.unitPrice) || 0),
    discountMinor: 0,
    taxRatePercent: isGst ? parseFloat(it.taxRatePercent) || 0 : 0,
  }));
  const computedTotals = computeInvoiceTotals(lineInputs);

  const handleSave = async () => {
    if (!customerName.trim()) {
      Alert.alert(t('common.error'), 'Customer name is required.');
      return;
    }

    if (computedTotals.grandTotalMinor <= 0) {
      Alert.alert(t('common.error'), 'Please enter valid line item amounts.');
      return;
    }

    setSaving(true);
    try {
      const invoiceId = crypto.randomUUID();
      const invoiceNumber = `${business?.invoicePrefix || 'INV-'}${Date.now().toString().slice(-4)}`;
      const now = new Date().toISOString();
      const todayDate = now.slice(0, 10);

      const invoice: Invoice = {
        id: invoiceId,
        businessId,
        invoiceNumber,
        customerId: selectedCustomerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || null,
        customerAddress: null,
        customerGstin: null,
        invoiceDate: todayDate,
        dueDate: null,
        isGst,
        subtotalMinor: computedTotals.subtotalMinor,
        taxTotalMinor: computedTotals.taxTotalMinor,
        discountTotalMinor: computedTotals.discountTotalMinor,
        grandTotalMinor: computedTotals.grandTotalMinor,
        amountPaidMinor: 0,
        status: 'ISSUED',
        notes: null,
        terms: 'Payment due upon receipt.',
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
        items: items.map((it, idx) => {
          const comp = computedTotals.items[idx]!;
          return {
            id: it.id,
            invoiceId,
            itemId: null,
            description: it.description.trim() || 'Item',
            quantity: comp.quantity,
            unit: 'piece',
            unitPriceMinor: comp.unitPriceMinor,
            discountMinor: comp.discountMinor,
            taxRatePercent: comp.taxRatePercent,
            taxAmountMinor: comp.taxAmountMinor,
            lineTotalMinor: comp.lineTotalMinor,
          };
        }),
      };

      await saveLocalInvoice(invoice, postToLedger);
      Alert.alert(t('common.success'), `Bill #${invoiceNumber} created!`);
      router.back();
    } catch {
      Alert.alert(t('common.error'), 'Failed to create invoice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{t('invoices.createInvoice')}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Customer Information Card */}
        <Card>
          <Text style={styles.sectionHeader}>{t('invoices.customer')}</Text>
          <TextInput
            style={styles.input}
            placeholder="Customer Name *"
            placeholderTextColor={colors.textSecondary}
            value={customerName}
            onChangeText={setCustomerName}
          />

          <TextInput
            style={styles.input}
            placeholder="Customer Phone (Optional)"
            placeholderTextColor={colors.textSecondary}
            keyboardType="phone-pad"
            value={customerPhone}
            onChangeText={setCustomerPhone}
          />

          {/* Quick Picker from existing customers */}
          {customers.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.custChips}>
              {customers.slice(0, 5).map((c) => (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => handleSelectCustomer(c)}
                  style={[styles.custChip, selectedCustomerId === c.id && styles.custChipSelected]}
                >
                  <Text
                    style={[
                      styles.custChipText,
                      selectedCustomerId === c.id && styles.custChipTextSelected,
                    ]}
                  >
                    👤 {c.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>GST Invoice</Text>
            <Switch
              value={isGst}
              onValueChange={setIsGst}
              trackColor={{ true: colors.brandPrimary, false: colors.borderSubtle }}
            />
          </View>

          {selectedCustomerId && (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Post automatically to customer ledger</Text>
              <Switch
                value={postToLedger}
                onValueChange={setPostToLedger}
                trackColor={{ true: colors.brandPrimary, false: colors.borderSubtle }}
              />
            </View>
          )}
        </Card>

        {/* Line Items Card */}
        <Card style={{ marginTop: spacing.md }}>
          <View style={styles.itemsHeader}>
            <Text style={styles.sectionHeader}>Line Items</Text>
            <TouchableOpacity onPress={addItemRow}>
              <Text style={styles.addText}>{t('invoices.addItem')}</Text>
            </TouchableOpacity>
          </View>

          {items.map((item, idx) => (
            <View key={item.id} style={styles.itemRow}>
              <View style={{ flex: 2, marginRight: spacing.sm }}>
                <TextInput
                  style={styles.input}
                  placeholder={t('invoices.itemName')}
                  value={item.description}
                  onChangeText={(val) => updateItem(idx, 'description', val)}
                />
              </View>

              <View style={{ flex: 1, marginRight: spacing.sm }}>
                <TextInput
                  style={styles.input}
                  placeholder="Qty"
                  keyboardType="numeric"
                  value={item.quantity}
                  onChangeText={(val) => updateItem(idx, 'quantity', val)}
                />
              </View>

              <View style={{ flex: 1.5 }}>
                <TextInput
                  style={styles.input}
                  placeholder="Price ₹"
                  keyboardType="decimal-pad"
                  value={item.unitPrice}
                  onChangeText={(val) => updateItem(idx, 'unitPrice', val)}
                />
              </View>

              {items.length > 1 && (
                <TouchableOpacity onPress={() => removeItem(idx)} style={styles.deleteBtn}>
                  <Text style={styles.deleteText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </Card>

        {/* Live Bill Totals Card */}
        <Card style={[styles.totalsCard, { marginTop: spacing.md }]}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>{t('invoices.subtotal')}:</Text>
            <Text style={styles.totalVal}>{formatINR(computedTotals.subtotalMinor)}</Text>
          </View>
          {isGst && (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{t('invoices.tax')}:</Text>
              <Text style={styles.totalVal}>{formatINR(computedTotals.taxTotalMinor)}</Text>
            </View>
          )}
          <View style={[styles.totalRow, styles.grandTotalRow]}>
            <Text style={styles.grandLabel}>{t('invoices.grandTotal')}:</Text>
            <Text style={styles.grandVal}>{formatINR(computedTotals.grandTotalMinor)}</Text>
          </View>
        </Card>

        <Button
          title={t('invoices.createInvoice')}
          variant="brand"
          onPress={handleSave}
          loading={saving}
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
    paddingTop: spacing.xxl,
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
  sectionHeader: {
    ...typography.headingSmall,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  input: {
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.sm,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  custChips: {
    flexDirection: 'row',
    marginBottom: spacing.sm,
  },
  custChip: {
    backgroundColor: colors.bgSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    marginRight: spacing.sm,
  },
  custChipSelected: {
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  custChipText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  custChipTextSelected: {
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  switchLabel: {
    ...typography.bodySmall,
    color: colors.textPrimary,
  },
  itemsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  addText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    fontWeight: '700',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  deleteBtn: {
    padding: spacing.xs,
    marginLeft: 4,
  },
  deleteText: {
    color: colors.statusDebit,
    fontWeight: '700',
    fontSize: 16,
  },
  totalsCard: {
    backgroundColor: colors.bgPrimary,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  totalLabel: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  totalVal: {
    ...typography.bodyMedium,
    fontWeight: '600',
  },
  grandTotalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
  },
  grandLabel: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  grandVal: {
    ...typography.amountMedium,
    color: colors.brandPrimary,
  },
});
