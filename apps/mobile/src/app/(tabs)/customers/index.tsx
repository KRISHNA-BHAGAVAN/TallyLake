import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  UserPlus,
  Search,
  Phone,
  Building2,
  ChevronDown,
  ChevronUp,
  Layers,
  Users,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../auth/auth-context';
import { getLocalCustomers } from '../../../db/local-queries';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { formatINR, calculateParentConsolidatedSummary } from '@tally-lake/core';

export default function CustomersScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business } = useAuth();
  const insets = useSafeAreaInsets();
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

  useFocusEffect(
    useCallback(() => {
      loadCustomers();
    }, [loadCustomers])
  );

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

  // 1. Map all sub-customers and parents from authoritative customers list
  const subCustomerMap = new Map<string, any[]>();
  const topLevelCustomers: any[] = [];

  for (const c of customers) {
    if (c.parentCustomerId) {
      const list = subCustomerMap.get(c.parentCustomerId) || [];
      list.push(c);
      subCustomerMap.set(c.parentCustomerId, list);
    } else {
      topLevelCustomers.push(c);
    }
  }

  // 2. Hierarchical search filtering
  const query = search.trim().toLowerCase();
  const filteredTopLevel = topLevelCustomers.filter((parent) => {
    if (!query) return true;
    const parentMatches =
      parent.name.toLowerCase().includes(query) || (parent.phone && parent.phone.includes(query));
    if (parentMatches) return true;

    // Check if any sub-customer of this parent matches
    const children = subCustomerMap.get(parent.id) || [];
    return children.some(
      (sc: any) => sc.name.toLowerCase().includes(query) || (sc.phone && sc.phone.includes(query))
    );
  });

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 10 }]}>
        <Text style={styles.title}>{t('customers.title')}</Text>
        <TouchableOpacity
          style={styles.addBtn}
          activeOpacity={0.8}
          onPress={() => router.push('/customers/create')}
        >
          <UserPlus size={16} color="#FFFFFF" strokeWidth={2.2} style={styles.addIcon} />
          <Text style={styles.addBtnText}>{t('customers.addCustomer')}</Text>
        </TouchableOpacity>
      </View>

      {/* Modern Search Bar with Icon */}
      <View style={styles.searchWrapper}>
        <View style={styles.searchContainer}>
          <Search size={18} color="#94A3B8" strokeWidth={2} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder={t('customers.searchPlaceholder')}
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      <FlatList
        data={filteredTopLevel}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={[styles.list, { paddingBottom: 32 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Users size={40} color="#94A3B8" strokeWidth={1.5} style={styles.emptyIcon} />
            <Text style={styles.emptyTitle}>No Customers Found</Text>
            <Text style={styles.emptySub}>
              Add your first customer or party to start managing ledger entries.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const subCustomers = subCustomerMap.get(item.id) || [];
          const isParent = subCustomers.length > 0;
          const childMatches =
            query.length > 0 &&
            subCustomers.some(
              (sc: any) =>
                sc.name.toLowerCase().includes(query) || (sc.phone && sc.phone.includes(query))
            );
          const isExpanded =
            expandedParents[item.id] !== undefined ? !!expandedParents[item.id] : childMatches;

          const subCustBalances = subCustomers.map((sc: any) => ({
            customerId: sc.id,
            name: sc.name,
            outstandingBalanceMinor: sc.balance.netBalanceMinor,
          }));

          const consolidatedSummary = calculateParentConsolidatedSummary({
            parentOwnBalanceMinor: item.balance.netBalanceMinor,
            subCustomers: subCustBalances,
            unallocatedCreditsMinor: 0,
          });

          const isDue = item.balance.netBalanceMinor > 0;
          const isAdvance = item.balance.netBalanceMinor < 0;
          const amountColor = isDue
            ? colors.statusDebit
            : isAdvance
              ? colors.statusCredit
              : colors.textMuted;

          return (
            <View style={styles.groupContainer}>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push(`/customers/${item.id}`)}
              >
                <View style={[styles.customerCard, isParent && styles.parentCard]}>
                  {/* Left Avatar with Initials */}
                  <View style={[styles.avatar, isParent && styles.parentAvatar]}>
                    <Text style={styles.avatarText}>{getInitials(item.name)}</Text>
                  </View>

                  <View style={styles.customerInfo}>
                    <View style={styles.nameRow}>
                      <Text style={styles.customerName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {isParent && (
                        <View style={styles.parentBadge}>
                          <Building2
                            size={11}
                            color={colors.brandPrimary}
                            strokeWidth={2}
                            style={styles.badgeIcon}
                          />
                          <Text style={styles.parentBadgeText}>{subCustomers.length} Branches</Text>
                        </View>
                      )}
                    </View>
                    {item.phone && (
                      <View style={styles.phoneRow}>
                        <Phone
                          size={12}
                          color={colors.textSecondary}
                          strokeWidth={2}
                          style={styles.phoneIcon}
                        />
                        <Text style={styles.customerPhone}>{item.phone}</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.balanceInfo}>
                    <Text style={[styles.balanceAmount, { color: amountColor }]}>
                      {formatINR(Math.abs(item.balance.netBalanceMinor))}
                    </Text>
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor: isDue
                            ? colors.statusDebitSoft
                            : isAdvance
                              ? colors.statusCreditSoft
                              : colors.bgSecondary,
                        },
                      ]}
                    >
                      <Text style={[styles.balanceLabel, { color: amountColor }]}>
                        {isDue
                          ? t('customers.netDue')
                          : isAdvance
                            ? t('customers.advance')
                            : t('customers.settled')}
                      </Text>
                    </View>
                  </View>
                </View>
              </TouchableOpacity>

              {/* Parent Actions & Sub-customer count */}
              {isParent && (
                <View style={styles.parentFooter}>
                  <TouchableOpacity
                    onPress={() => router.push(`/customers/${item.id}/consolidated`)}
                    style={styles.consolidatedLink}
                  >
                    <Layers
                      size={13}
                      color={colors.brandPrimary}
                      strokeWidth={2}
                      style={styles.footerIcon}
                    />
                    <Text style={styles.consolidatedText}>
                      Consolidated Due:{' '}
                      {formatINR(
                        Math.max(0, consolidatedSummary.grossConsolidatedOutstandingMinor)
                      )}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => toggleExpand(item.id)}
                    style={styles.expandToggle}
                  >
                    <Text style={styles.expandText}>{isExpanded ? 'Hide' : 'Show'}</Text>
                    {isExpanded ? (
                      <ChevronUp size={14} color={colors.brandPrimary} strokeWidth={2} />
                    ) : (
                      <ChevronDown size={14} color={colors.brandPrimary} strokeWidth={2} />
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* Nested Sub-Customers */}
              {isParent && isExpanded && (
                <View style={styles.subCustomerContainer}>
                  {subCustomers.map((sc) => {
                    const scDue = sc.balance.netBalanceMinor > 0;
                    const scColor = scDue
                      ? colors.statusDebit
                      : sc.balance.netBalanceMinor < 0
                        ? colors.statusCredit
                        : '#64748B';

                    return (
                      <TouchableOpacity
                        key={sc.id}
                        activeOpacity={0.7}
                        onPress={() => router.push(`/customers/${sc.id}`)}
                        style={styles.subCustomerRow}
                      >
                        <View style={styles.subBranchLine} />
                        <View style={styles.subCustomerInfo}>
                          <Text style={styles.subCustomerName} numberOfLines={1}>
                            {sc.name}
                          </Text>
                          {sc.phone && (
                            <View style={styles.phoneRow}>
                              <Phone
                                size={11}
                                color="#94A3B8"
                                strokeWidth={2}
                                style={styles.phoneIcon}
                              />
                              <Text style={styles.subCustomerPhone}>{sc.phone}</Text>
                            </View>
                          )}
                        </View>
                        <View style={styles.subBalanceInfo}>
                          <Text style={[styles.subBalanceAmount, { color: scColor }]}>
                            {formatINR(Math.abs(sc.balance.netBalanceMinor))}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: colors.bgPrimary,
  },
  title: {
    fontFamily: 'Segoe UI',
    fontSize: 22,
    fontWeight: '700',
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.md,
  },
  addIcon: {
    marginRight: 6,
  },
  addBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textInverse,
  },
  searchWrapper: {
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgSecondary,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 42,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: colors.textPrimary,
  },
  list: {
    padding: 16,
    paddingBottom: 32,
  },
  groupContainer: {
    marginBottom: 10,
  },
  customerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  parentCard: {
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  parentAvatar: {
    backgroundColor: colors.brandSoft,
  },
  avatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  customerInfo: {
    flex: 1,
    marginRight: 12,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  customerName: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  parentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeIcon: {
    marginRight: 3,
  },
  parentBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.brandPrimary,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  phoneIcon: {
    marginRight: 4,
  },
  customerPhone: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
  },
  balanceInfo: {
    alignItems: 'flex-end',
  },
  balanceAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.xs,
  },
  balanceLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
  },
  parentFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgCanvas,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: colors.borderSubtle,
  },
  consolidatedLink: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerIcon: {
    marginRight: 5,
  },
  consolidatedText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.brandPrimary,
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 2,
  },
  expandText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.brandPrimary,
  },
  subCustomerContainer: {
    backgroundColor: colors.bgCanvas,
    borderLeftWidth: 2,
    borderLeftColor: colors.brandPrimary,
    marginLeft: 18,
    paddingLeft: 12,
    marginTop: 4,
    marginBottom: 4,
  },
  subCustomerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
    padding: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: 6,
  },
  subBranchLine: {
    width: 3,
    height: 16,
    backgroundColor: colors.borderLight,
    borderRadius: 2,
    marginRight: 8,
  },
  subCustomerInfo: {
    flex: 1,
  },
  subCustomerName: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  subCustomerPhone: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textMuted,
  },
  subBalanceInfo: {
    alignItems: 'flex-end',
  },
  subBalanceAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 48,
  },
  emptyIcon: {
    marginBottom: 12,
  },
  emptyTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 6,
  },
  emptySub: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
});
