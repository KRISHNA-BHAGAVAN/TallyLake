import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Modal,
  Linking,
} from 'react-native';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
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
  Filter,
  Wallet,
  FileText,
  ChevronRight,
  Check,
  BookOpen,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../auth/auth-context';
import { getLocalCustomers, getLocalSuppliers } from '../../../db/local-queries';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import {
  formatINR,
  calculateParentConsolidatedSummary,
  calculateCustomersAggregateSummary,
  calculateSuppliersAggregateSummary,
} from '@tally-lake/core';
import { SupplierCard } from '../../../components/SupplierCard';
import { BusinessBookModal } from '../../../components/BusinessBookModal';

export type PartySortFilterOption = 'RECENT' | 'NAME' | 'HIGHEST_AMOUNT' | 'PENDING_FIRST';

export default function CustomersScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { business } = useAuth();
  const insets = useSafeAreaInsets();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  // Active Tab: CUSTOMERS vs SUPPLIERS
  const [activeTab, setActiveTab] = useState<'CUSTOMERS' | 'SUPPLIERS'>(
    params.tab?.toUpperCase() === 'SUPPLIERS' ? 'SUPPLIERS' : 'CUSTOMERS'
  );

  useEffect(() => {
    if (params.tab?.toUpperCase() === 'SUPPLIERS') {
      setActiveTab('SUPPLIERS');
    } else if (params.tab?.toUpperCase() === 'CUSTOMERS') {
      setActiveTab('CUSTOMERS');
    }
  }, [params.tab]);

  const [customers, setCustomers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [sortOption, setSortOption] = useState<PartySortFilterOption>('RECENT');
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [businessModalVisible, setBusinessModalVisible] = useState(false);
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);

  const loadParties = useCallback(async () => {
    try {
      const [custData, suppData] = await Promise.all([
        getLocalCustomers(businessId),
        getLocalSuppliers(businessId),
      ]);
      setCustomers(custData);
      setSuppliers(suppData);
    } catch (err) {
      console.error('Failed to load parties:', err);
    }
  }, [businessId]);

  useFocusEffect(
    useCallback(() => {
      loadParties();
    }, [loadParties])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadParties();
    setRefreshing(false);
  };

  const toggleExpand = (parentId: string) => {
    setExpandedParents((prev) => ({
      ...prev,
      [parentId]: !prev[parentId],
    }));
  };

  // Summaries
  const customerSummary = useMemo(() => {
    return calculateCustomersAggregateSummary(
      customers.map((c) => ({ netBalanceMinor: c.balance?.netBalanceMinor || 0 }))
    );
  }, [customers]);

  const supplierSummary = useMemo(() => {
    return calculateSuppliersAggregateSummary(
      suppliers.map((s) => ({ netBalanceMinor: s.balance?.netBalanceMinor || 0 }))
    );
  }, [suppliers]);

  // Tab-scoped summary metrics
  // Dispatch: "Shows both 'You'll Give' (Red) and 'You'll Get' (Green) amounts + 'VIEW REPORT >' button"
  const youWillGiveMinor =
    activeTab === 'CUSTOMERS'
      ? customerSummary.totalYouWillGiveMinor
      : supplierSummary.totalYouWillGiveMinor;

  const youWillGetMinor =
    activeTab === 'CUSTOMERS'
      ? customerSummary.totalYouWillGetMinor
      : supplierSummary.totalYouWillGetMinor;

  // Sorting and filtering helper
  const sortParties = useCallback(
    <T extends { name: string; balance?: any; lastActivityAt?: string | null; createdAt?: string }>(
      items: T[]
    ): T[] => {
      const sorted = [...items].sort((a, b) => {
        if (sortOption === 'NAME') {
          return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        }
        if (sortOption === 'HIGHEST_AMOUNT') {
          const balA = Math.abs(a.balance?.netBalanceMinor || 0);
          const balB = Math.abs(b.balance?.netBalanceMinor || 0);
          return balB - balA;
        }
        if (sortOption === 'PENDING_FIRST') {
          const aPending = (a.balance?.netBalanceMinor || 0) !== 0 ? 1 : 0;
          const bPending = (b.balance?.netBalanceMinor || 0) !== 0 ? 1 : 0;
          if (aPending !== bPending) return bPending - aPending;
          const balA = Math.abs(a.balance?.netBalanceMinor || 0);
          const balB = Math.abs(b.balance?.netBalanceMinor || 0);
          return balB - balA;
        }
        // RECENT: sort descending by lastActivityAt (fallback createdAt)
        const timeA = new Date(a.lastActivityAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.lastActivityAt || b.createdAt || 0).getTime();
        const safeA = Number.isNaN(timeA) ? 0 : timeA;
        const safeB = Number.isNaN(timeB) ? 0 : timeB;
        return safeB - safeA;
      });
      return sorted;
    },
    [sortOption]
  );

  // 1. Customer Hierarchy & Filter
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

  const query = search.trim().toLowerCase();

  const filteredTopLevelCustomers = useMemo(() => {
    let filtered = topLevelCustomers;
    if (query) {
      filtered = topLevelCustomers.filter((parent) => {
        const parentMatches =
          parent.name.toLowerCase().includes(query) ||
          (parent.phone && parent.phone.includes(query));
        if (parentMatches) return true;

        const children = subCustomerMap.get(parent.id) || [];
        return children.some(
          (sc: any) =>
            sc.name.toLowerCase().includes(query) || (sc.phone && sc.phone.includes(query))
        );
      });
    }
    return sortParties(filtered);
  }, [topLevelCustomers, query, subCustomerMap, sortParties]);

  // 2. Suppliers Filter & Sort
  const filteredSuppliers = useMemo(() => {
    let filtered = suppliers;
    if (query) {
      filtered = suppliers.filter(
        (s) => s.name.toLowerCase().includes(query) || (s.phone && s.phone.includes(query))
      );
    }
    return sortParties(filtered);
  }, [suppliers, query, sortParties]);

  const getInitials = (name: string) => {
    return (
      name
        .split(' ')
        .map((w) => w[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('')
        .toUpperCase() || 'C'
    );
  };

  return (
    <View style={styles.container}>
      {/* Brand Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.xs }]}>
        <View style={styles.businessRow}>
          <TouchableOpacity
            style={styles.businessTrigger}
            activeOpacity={0.7}
            onPress={() => setBusinessModalVisible(true)}
            testID="business-book-switcher-trigger"
          >
            <BookOpen size={20} color="#FFFFFF" style={styles.bookIcon} />
            <Text style={styles.businessTitle} numberOfLines={1}>
              {business?.name || 'My Business Book'}
            </Text>
            <ChevronDown size={18} color="#FFFFFF" style={styles.chevronIcon} />
          </TouchableOpacity>

          <View style={styles.coinBadge}>
            <View style={styles.coinCircle}>
              <Text style={styles.coinSymbol}>₹</Text>
            </View>
            <Text style={styles.coinBadgeText}>10</Text>
          </View>
        </View>

        {/* Top Segmented Sub-Tabs: CUSTOMERS vs SUPPLIERS */}
        <View style={styles.segmentedTabsContainer}>
          <TouchableOpacity
            style={styles.segmentedTab}
            activeOpacity={0.8}
            onPress={() => setActiveTab('CUSTOMERS')}
            testID="parties-tab-customers"
          >
            <Text
              style={[
                styles.segmentedTabText,
                activeTab === 'CUSTOMERS' && styles.segmentedTabTextActive,
              ]}
            >
              CUSTOMERS ({customers.length})
            </Text>
            {activeTab === 'CUSTOMERS' && (
              <View style={styles.activeTabUnderline} testID="parties-tab-active-indicator" />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.segmentedTab}
            activeOpacity={0.8}
            onPress={() => setActiveTab('SUPPLIERS')}
            testID="parties-tab-suppliers"
          >
            <Text
              style={[
                styles.segmentedTabText,
                activeTab === 'SUPPLIERS' && styles.segmentedTabTextActive,
              ]}
            >
              SUPPLIERS ({suppliers.length})
            </Text>
            {activeTab === 'SUPPLIERS' && (
              <View style={styles.activeTabUnderline} testID="parties-tab-active-indicator" />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Dual Net Balance Summary Card */}
      <View style={styles.summaryCard} testID="parties-summary-card">
        <View style={styles.summaryMetricsRow}>
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel}>You'll Give</Text>
            <Text
              style={[styles.summaryAmount, { color: colors.statusDebit }]}
              testID="summary-give-amount"
            >
              {formatINR(youWillGiveMinor)}
            </Text>
          </View>

          <View style={styles.summaryDivider} />

          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel}>You'll Get</Text>
            <Text
              style={[styles.summaryAmount, { color: colors.statusCredit }]}
              testID="summary-get-amount"
            >
              {formatINR(youWillGetMinor)}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.summaryReportRow}
          activeOpacity={0.7}
          onPress={() => router.push('/more/reports')}
          testID="summary-view-reports-btn"
        >
          <FileText size={15} color={colors.brandPrimary} strokeWidth={2} />
          <Text style={styles.summaryReportText}>VIEW REPORT &gt;</Text>
        </TouchableOpacity>
      </View>

      {/* Search & Filter Toolbar with Cashbook Quick Button */}
      <View style={styles.searchToolbar}>
        <View style={styles.searchInputContainer}>
          <Search size={18} color="#94A3B8" strokeWidth={2} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder={activeTab === 'CUSTOMERS' ? 'Search Customer' : 'Search Supplier'}
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
            testID="parties-search-input"
          />
          <TouchableOpacity
            style={styles.filterButton}
            activeOpacity={0.7}
            onPress={() => setFilterModalVisible(true)}
            testID="parties-filter-btn"
          >
            <Filter size={15} color={colors.brandPrimary} strokeWidth={2} />
            <Text style={styles.filterButtonText}>Filters</Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'CUSTOMERS' && (
          <TouchableOpacity
            style={styles.cashbookQuickBtn}
            activeOpacity={0.8}
            onPress={() => router.push('/more/cashbook')}
            testID="parties-cashbook-quick-btn"
          >
            <Wallet size={16} color={colors.brandPrimary} strokeWidth={2} />
            <Text style={styles.cashbookQuickBtnText}>Cashbook</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Cashbook Shortcut Banner */}
      {activeTab === 'CUSTOMERS' && (
        <View style={styles.cashbookBanner} testID="cashbook-shortcut-banner">
          <View style={styles.cashbookBannerIconBox}>
            <Wallet size={20} color={colors.brandPrimary} strokeWidth={2} />
          </View>
          <View style={styles.cashbookBannerContent}>
            <Text style={styles.cashbookBannerTitle}>Cashbook</Text>
            <Text style={styles.cashbookBannerSub}>Track daily cash in/out</Text>
          </View>
          <TouchableOpacity
            style={styles.cashbookBannerOpenBtn}
            activeOpacity={0.8}
            onPress={() => router.push('/more/cashbook')}
            testID="cashbook-shortcut-open-btn"
          >
            <Text style={styles.cashbookBannerOpenText}>OPEN</Text>
            <ChevronRight size={15} color={colors.brandPrimary} strokeWidth={2.5} />
          </TouchableOpacity>
        </View>
      )}

      {/* Party List FlatList */}
      {activeTab === 'CUSTOMERS' ? (
        <FlatList
          data={filteredTopLevelCustomers}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerStyle={[styles.list, { paddingBottom: 100 + insets.bottom }]}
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
              outstandingBalanceMinor: sc.balance?.netBalanceMinor || 0,
            }));

            const consolidatedSummary = calculateParentConsolidatedSummary({
              parentOwnBalanceMinor: item.balance?.netBalanceMinor || 0,
              subCustomers: subCustBalances,
              unallocatedCreditsMinor: 0,
            });

            const isDue = (item.balance?.netBalanceMinor || 0) > 0;
            const isAdvance = (item.balance?.netBalanceMinor || 0) < 0;
            const amountColor = isDue
              ? colors.statusDebit
              : isAdvance
                ? colors.statusCredit
                : colors.textMuted;

            return (
              <View style={styles.groupContainer} testID={`customer-item-${item.id}`}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => router.push(`/customers/${item.id}`)}
                >
                  <View style={[styles.customerCard, isParent && styles.parentCard]}>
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
                            <Text style={styles.parentBadgeText}>
                              {subCustomers.length} Branches
                            </Text>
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
                        {formatINR(Math.abs(item.balance?.netBalanceMinor || 0))}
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
                          {isDue ? 'Net Due' : isAdvance ? 'Advance' : 'Settled'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>

                {/* Parent Consolidated Banner */}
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

                {/* Sub-Customers Rows */}
                {isParent && isExpanded && (
                  <View style={styles.subCustomerContainer}>
                    {subCustomers.map((sc) => {
                      const scDue = (sc.balance?.netBalanceMinor || 0) > 0;
                      const scColor = scDue
                        ? colors.statusDebit
                        : (sc.balance?.netBalanceMinor || 0) < 0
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
                              {formatINR(Math.abs(sc.balance?.netBalanceMinor || 0))}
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
      ) : (
        <FlatList
          data={filteredSuppliers}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerStyle={[styles.list, { paddingBottom: 100 + insets.bottom }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Users size={40} color="#94A3B8" strokeWidth={1.5} style={styles.emptyIcon} />
              <Text style={styles.emptyTitle}>No Suppliers Found</Text>
              <Text style={styles.emptySub}>
                Add your suppliers and vendors to track purchases, payments, and credit ledgers.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <SupplierCard
              supplier={item}
              onPress={() => router.push(`/suppliers/${item.id}`)}
              onRequestPress={() => {
                if (item.phone) {
                  const clean = item.phone.replace(/[^\d]/g, '');
                  Linking.openURL(`whatsapp://send?phone=${clean}`);
                }
              }}
            />
          )}
        />
      )}

      {/* Sticky Bottom Action Button (FAB) */}
      <View style={[styles.fabContainer, { bottom: insets.bottom + 16 }]}>
        <TouchableOpacity
          style={[styles.fab, activeTab === 'SUPPLIERS' ? styles.fabSupplier : styles.fabCustomer]}
          activeOpacity={0.85}
          onPress={() => {
            if (activeTab === 'CUSTOMERS') {
              router.push('/customers/create');
            } else {
              router.push('/suppliers/create');
            }
          }}
          testID="parties-fab-btn"
        >
          <UserPlus size={18} color="#FFFFFF" strokeWidth={2.2} />
          <Text style={styles.fabText}>
            {activeTab === 'CUSTOMERS' ? '+ ADD CUSTOMER' : '+ ADD SUPPLIER'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Filter & Sort Bottom Sheet Modal */}
      <Modal
        visible={filterModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setFilterModalVisible(false)}
        >
          <View
            style={[styles.modalSheet, { paddingBottom: insets.bottom + 20 }]}
            testID="parties-filter-modal"
          >
            <View style={styles.modalDragHandle} />
            <Text style={styles.modalTitle}>Sort & Filter Parties</Text>

            <TouchableOpacity
              style={styles.filterOptionRow}
              onPress={() => {
                setSortOption('RECENT');
                setFilterModalVisible(false);
              }}
              testID="filter-opt-recent"
            >
              <View style={styles.filterOptionInfo}>
                <Text style={styles.filterOptionTitle}>Recent Activity</Text>
                <Text style={styles.filterOptionSubtitle}>
                  Sort by latest transactions or creation
                </Text>
              </View>
              {sortOption === 'RECENT' && (
                <View style={styles.radioActiveIndicator}>
                  <Check size={14} color="#FFFFFF" strokeWidth={3} />
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.filterOptionRow}
              onPress={() => {
                setSortOption('NAME');
                setFilterModalVisible(false);
              }}
              testID="filter-opt-name"
            >
              <View style={styles.filterOptionInfo}>
                <Text style={styles.filterOptionTitle}>Name (A - Z)</Text>
                <Text style={styles.filterOptionSubtitle}>Alphabetical party name order</Text>
              </View>
              {sortOption === 'NAME' && (
                <View style={styles.radioActiveIndicator}>
                  <Check size={14} color="#FFFFFF" strokeWidth={3} />
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.filterOptionRow}
              onPress={() => {
                setSortOption('HIGHEST_AMOUNT');
                setFilterModalVisible(false);
              }}
              testID="filter-opt-highest"
            >
              <View style={styles.filterOptionInfo}>
                <Text style={styles.filterOptionTitle}>Highest Amount</Text>
                <Text style={styles.filterOptionSubtitle}>Sort by largest outstanding balance</Text>
              </View>
              {sortOption === 'HIGHEST_AMOUNT' && (
                <View style={styles.radioActiveIndicator}>
                  <Check size={14} color="#FFFFFF" strokeWidth={3} />
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.filterOptionRow}
              onPress={() => {
                setSortOption('PENDING_FIRST');
                setFilterModalVisible(false);
              }}
              testID="filter-opt-pending"
            >
              <View style={styles.filterOptionInfo}>
                <Text style={styles.filterOptionTitle}>Pending Dues First</Text>
                <Text style={styles.filterOptionSubtitle}>
                  Non-zero balances first, settled parties last
                </Text>
              </View>
              {sortOption === 'PENDING_FIRST' && (
                <View style={styles.radioActiveIndicator}>
                  <Check size={14} color="#FFFFFF" strokeWidth={3} />
                </View>
              )}
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Business Book Switcher Bottom Sheet */}
      <BusinessBookModal
        visible={businessModalVisible}
        onClose={() => setBusinessModalVisible(false)}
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
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 16,
    paddingBottom: 0,
  },
  businessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  businessTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  bookIcon: {
    marginRight: 8,
  },
  chevronIcon: {
    marginLeft: 6,
  },
  businessTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    maxWidth: '78%',
  },
  coinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  coinCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  coinSymbol: {
    fontSize: 12,
    fontWeight: '800',
    color: '#78350F',
  },
  coinBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  segmentedTabsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
  },
  segmentedTab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
  },
  segmentedTabText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.7)',
    textTransform: 'uppercase',
  },
  segmentedTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  activeTabUnderline: {
    position: 'absolute',
    bottom: 0,
    left: '15%',
    right: '15%',
    height: 3,
    backgroundColor: '#F59E0B',
    borderRadius: 2,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    overflow: 'hidden',
  },
  summaryMetricsRow: {
    flexDirection: 'row',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  summaryCol: {
    flex: 1,
    alignItems: 'center',
  },
  summaryDivider: {
    width: 1,
    backgroundColor: colors.borderSubtle,
    marginVertical: 4,
  },
  summaryLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  summaryAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  summaryReportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: '#F8FAFC',
    gap: 6,
  },
  summaryReportText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
    letterSpacing: 0.5,
  },
  searchToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  searchInputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    height: 42,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: colors.textPrimary,
  },
  filterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingLeft: 8,
    borderLeftWidth: 1,
    borderLeftColor: '#E2E8F0',
  },
  filterButtonText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  cashbookQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: radii.md,
    paddingHorizontal: 10,
    height: 42,
  },
  cashbookQuickBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  cashbookBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: radii.md,
    marginHorizontal: 16,
    marginVertical: 4,
    padding: 10,
  },
  cashbookBannerIconBox: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  cashbookBannerContent: {
    flex: 1,
  },
  cashbookBannerTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cashbookBannerSub: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
  },
  cashbookBannerOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  cashbookBannerOpenText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '800',
    color: colors.brandPrimary,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  groupContainer: {
    marginBottom: 8,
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
    borderRadius: radii.full,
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
  fabContainer: {
    position: 'absolute',
    right: 16,
    zIndex: 10,
  },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: radii.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  fabCustomer: {
    backgroundColor: colors.brandPrimary,
  },
  fabSupplier: {
    backgroundColor: '#0F766E', // Teal matching suppliers_view.jpeg
  },
  fabText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  modalDragHandle: {
    width: 40,
    height: 4,
    backgroundColor: '#CBD5E1',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 16,
  },
  filterOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  filterOptionInfo: {
    flex: 1,
  },
  filterOptionTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  filterOptionSubtitle: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  radioActiveIndicator: {
    width: 22,
    height: 22,
    borderRadius: radii.full,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
