import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../auth/auth-context';
import { getLocalCustomers } from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { formatINR } from '@tally-lake/core';

export default function CustomersScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [customers, setCustomers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);

  const loadCustomers = useCallback(async () => {
    try {
      const data = await getLocalCustomers(businessId);
      setCustomers(data);
    } catch (err) {
      console.error('Failed to load customers:', err);
    }
  }, [businessId]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadCustomers();
    setRefreshing(false);
  };

  const toggleExpand = (parentId: string) => {
    setExpandedParents((prev) => ({
      ...prev,
      [parentId]: !prev[parentId],
    }));
  };

  // Filter by search query
  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) || (c.phone && c.phone.includes(search))
  );

  // Separate parents, sub-customers, and independents
  const subCustomerMap = new Map<string, any[]>();
  const topLevelCustomers: any[] = [];

  for (const c of filtered) {
    if (c.parentCustomerId) {
      const list = subCustomerMap.get(c.parentCustomerId) || [];
      list.push(c);
      subCustomerMap.set(c.parentCustomerId, list);
    } else {
      topLevelCustomers.push(c);
    }
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>{t('customers.title')}</Text>
        <Button
          title={t('customers.addCustomer')}
          variant="brand"
          onPress={() => router.push('/customers/create')}
          style={styles.addBtn}
        />
      </View>

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder={t('customers.searchPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <FlatList
        data={topLevelCustomers}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const subCustomers = subCustomerMap.get(item.id) || [];
          const isParent = subCustomers.length > 0;
          const isExpanded = !!expandedParents[item.id];

          // Compute gross due if parent
          let grossDueMinor = item.balance.netBalanceMinor > 0 ? item.balance.netBalanceMinor : 0;
          subCustomers.forEach((sc) => {
            if (sc.balance.netBalanceMinor > 0) grossDueMinor += sc.balance.netBalanceMinor;
          });

          return (
            <View style={styles.groupContainer}>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push(`/customers/${item.id}`)}
              >
                <Card style={[styles.customerCard, isParent && styles.parentCard]}>
                  <View style={styles.cardHeader}>
                    <View style={styles.customerInfo}>
                      <View style={styles.nameRow}>
                        <Text style={styles.customerName}>{item.name}</Text>
                        {isParent && (
                          <View style={styles.parentBadge}>
                            <Text style={styles.parentBadgeText}>
                              🏢 {subCustomers.length} Branches
                            </Text>
                          </View>
                        )}
                      </View>
                      {item.phone && <Text style={styles.customerPhone}>📞 {item.phone}</Text>}
                    </View>

                    <View style={styles.balanceInfo}>
                      <Text
                        style={[
                          styles.balanceAmount,
                          {
                            color:
                              item.balance.netBalanceMinor > 0
                                ? colors.statusDebit
                                : item.balance.netBalanceMinor < 0
                                  ? colors.statusCredit
                                  : colors.textSecondary,
                          },
                        ]}
                      >
                        {formatINR(Math.abs(item.balance.netBalanceMinor))}
                      </Text>
                      <Text style={styles.balanceLabel}>
                        {item.balance.netBalanceMinor > 0
                          ? t('customers.netDue')
                          : item.balance.netBalanceMinor < 0
                            ? t('customers.advance')
                            : t('customers.settled')}
                      </Text>
                    </View>
                  </View>

                  {/* Parent Actions & Sub-customer count */}
                  {isParent && (
                    <View style={styles.parentFooter}>
                      <TouchableOpacity
                        onPress={() => router.push(`/customers/${item.id}/consolidated`)}
                        style={styles.consolidatedLink}
                      >
                        <Text style={styles.consolidatedText}>
                          📊 Consolidated: {formatINR(grossDueMinor)} →
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => toggleExpand(item.id)}
                        style={styles.expandToggle}
                      >
                        <Text style={styles.expandText}>
                          {isExpanded ? 'Hide Branches ▲' : 'Show Branches ▼'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </Card>
              </TouchableOpacity>

              {/* Nested Sub-Customers */}
              {isParent && isExpanded && (
                <View style={styles.subCustomerContainer}>
                  {subCustomers.map((sc) => (
                    <TouchableOpacity
                      key={sc.id}
                      activeOpacity={0.7}
                      onPress={() => router.push(`/customers/${sc.id}`)}
                      style={styles.subCustomerRow}
                    >
                      <View style={styles.treeConnector} />
                      <View style={styles.subCustomerContent}>
                        <View>
                          <Text style={styles.subCustomerName}>{sc.name}</Text>
                          {sc.phone && <Text style={styles.subCustomerPhone}>{sc.phone}</Text>}
                        </View>
                        <Text
                          style={[
                            styles.subCustomerAmount,
                            {
                              color:
                                sc.balance.netBalanceMinor > 0
                                  ? colors.statusDebit
                                  : sc.balance.netBalanceMinor < 0
                                    ? colors.statusCredit
                                    : colors.textSecondary,
                            },
                          ]}
                        >
                          {formatINR(Math.abs(sc.balance.netBalanceMinor))}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No customers found.</Text>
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
    paddingTop: spacing.xxl,
    paddingBottom: spacing.sm,
  },
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  addBtn: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  searchContainer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  searchInput: {
    backgroundColor: colors.bgSecondary,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.textPrimary,
    fontSize: 14,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  groupContainer: {
    marginBottom: spacing.sm,
  },
  customerCard: {
    marginBottom: 0,
    padding: spacing.md,
  },
  parentCard: {
    backgroundColor: colors.bgSecondary,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  customerInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  customerName: {
    ...typography.bodyLarge,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  parentBadge: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.sm,
    marginLeft: spacing.xs,
  },
  parentBadgeText: {
    ...typography.caption,
    color: colors.brandPrimary,
    fontWeight: '700',
  },
  customerPhone: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  balanceInfo: {
    alignItems: 'flex-end',
  },
  balanceAmount: {
    ...typography.amountMedium,
  },
  balanceLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  parentFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  consolidatedLink: {
    paddingVertical: 2,
  },
  consolidatedText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    fontWeight: '700',
  },
  expandToggle: {
    paddingVertical: 2,
  },
  expandText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  subCustomerContainer: {
    marginLeft: spacing.lg,
    borderLeftWidth: 2,
    borderLeftColor: colors.borderSubtle,
    paddingLeft: spacing.md,
    marginTop: spacing.xs,
  },
  subCustomerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  treeConnector: {
    width: 12,
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginRight: spacing.xs,
  },
  subCustomerContent: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subCustomerName: {
    ...typography.bodyMedium,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  subCustomerPhone: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  subCustomerAmount: {
    ...typography.bodyMedium,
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
