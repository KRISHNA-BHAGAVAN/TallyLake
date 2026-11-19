import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../auth/auth-context';
import { getLocalInvoices } from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatINR } from '@tally-lake/core';
import { Invoice } from '@tally-lake/contracts';

export default function InvoicesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business } = useAuth();
  const insets = useSafeAreaInsets();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadInvoices = useCallback(async () => {
    try {
      const list = await getLocalInvoices(businessId);
      setInvoices(list);
    } catch (err) {
      console.error('Failed to load invoices:', err);
    }
  }, [businessId]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadInvoices();
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <Text style={styles.title}>{t('invoices.title')}</Text>
        <Button
          title={t('invoices.createInvoice')}
          variant="brand"
          onPress={() => router.push('/invoices/create')}
          style={styles.createBtn}
        />
      </View>

      <FlatList
        data={invoices}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={[styles.list, { paddingBottom: spacing.xxl + insets.bottom }]}
        renderItem={({ item }) => (
          <TouchableOpacity activeOpacity={0.8} onPress={() => router.push(`/invoices/${item.id}`)}>
            <Card style={styles.invoiceCard}>
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.invoiceNo}>Bill #{item.invoiceNumber}</Text>
                  <Text style={styles.customerName}>{item.customerName}</Text>
                  <Text style={styles.date}>Date: {item.invoiceDate}</Text>
                </View>

                <View style={styles.cardRight}>
                  <Text style={styles.grandTotal}>{formatINR(item.grandTotalMinor)}</Text>
                  <View
                    style={[
                      styles.statusPill,
                      item.status === 'PAID'
                        ? { backgroundColor: colors.statusCreditSoft }
                        : { backgroundColor: colors.brandSoft },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        item.status === 'PAID'
                          ? { color: colors.statusCredit }
                          : { color: colors.brandPrimary },
                      ]}
                    >
                      {item.isGst ? 'GST • ' : ''}
                      {item.status}
                    </Text>
                  </View>
                </View>
              </View>
            </Card>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No bills generated yet.</Text>
          </Card>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  createBtn: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  list: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  invoiceCard: {
    padding: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  invoiceNo: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  customerName: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
  },
  date: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  cardRight: {
    alignItems: 'flex-end',
  },
  grandTotal: {
    ...typography.amountMedium,
    color: colors.textPrimary,
  },
  statusPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.sm,
    marginTop: 4,
  },
  statusText: {
    ...typography.caption,
    fontWeight: '700',
  },
  emptyCard: {
    alignItems: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
});
