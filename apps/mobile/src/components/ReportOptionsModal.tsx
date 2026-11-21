import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  FlatList,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  Search,
  ChevronDown,
  X,
  Share2,
} from 'lucide-react-native';
import { colors, radii, spacing, typography, fontFamilies } from '../theme/tokens';
import {
  toDateString,
  getDateRangeForPreset,
  filterReportEntries,
  calculateReportSummary,
  formatINR,
  ReportDatePreset,
  ReportEntryTypeFilter,
} from '@tally-lake/core';
import type { Customer, Supplier, LedgerEntry, SupplierLedgerEntry } from '@tally-lake/contracts';
import { DatePicker } from './DatePicker';
import { generatePartyStatementPdf, sharePartyStatementPdf } from '../services/pdf-statement';

export interface ReportOptionsModalProps {
  visible: boolean;
  onClose: () => void;
  party: Customer | Supplier | null;
  partyType: 'CUSTOMER' | 'SUPPLIER';
  entries: (LedgerEntry | SupplierLedgerEntry | any)[];
  businessName?: string;
  businessPhone?: string;
}

export function ReportOptionsModal({
  visible,
  onClose,
  party,
  partyType,
  entries,
  businessName = 'TallyLake',
  businessPhone = '+91-9606800800',
}: ReportOptionsModalProps) {
  const insets = useSafeAreaInsets();

  const [datePreset, setDatePreset] = useState<ReportDatePreset>('ALL');
  const [startDate, setStartDate] = useState<string | null>(null);
  const [endDate, setEndDate] = useState<string | null>(null);
  const [entryType, setEntryType] = useState<ReportEntryTypeFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Hidden date picker trigger state
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const applyPreset = (preset: ReportDatePreset) => {
    setDatePreset(preset);
    if (preset === 'CUSTOM') {
      setShowStartPicker(true);
      return;
    }
    const range = getDateRangeForPreset(preset);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const handleStartDateChange = (date: string) => {
    setStartDate(date);
    setDatePreset('CUSTOM');
    setShowStartPicker(false);
  };

  const handleEndDateChange = (date: string) => {
    setEndDate(date);
    setDatePreset('CUSTOM');
    setShowEndPicker(false);
  };

  // Filter entries
  const filteredEntries = useMemo(() => {
    return filterReportEntries(
      entries || [],
      {
        datePreset,
        startDate,
        endDate,
        entryType,
        searchQuery,
      },
      partyType
    );
  }, [entries, datePreset, startDate, endDate, entryType, searchQuery, partyType]);

  // Compute live summary
  const summary = useMemo(() => {
    return calculateReportSummary(filteredEntries, partyType);
  }, [filteredEntries, partyType]);

  const formatDateDisplay = (dateStr?: string | null, fallback = 'SELECT DATE') => {
    if (!dateStr) return fallback;
    const d = new Date(dateStr + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return dateStr;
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
    const month = months[d.getMonth()] || '';
    const year = String(d.getFullYear()).slice(-2);
    return `${day} ${month} ${year}`;
  };

  const entryTypeLabel =
    entryType === 'ALL' ? 'ALL' : entryType === 'YOU_GAVE' ? 'YOU GAVE' : 'YOU GOT';

  const dateRangeLabel = useMemo(() => {
    if (startDate && endDate) {
      return `(${formatDateDisplay(startDate)} - ${formatDateDisplay(endDate)})`;
    }
    if (startDate) {
      return `(From ${formatDateDisplay(startDate)})`;
    }
    if (endDate) {
      return `(Until ${formatDateDisplay(endDate)})`;
    }
    return '(All Entries)';
  }, [startDate, endDate]);

  const handleDownload = async () => {
    if (!party) return;
    setIsGenerating(true);
    try {
      const uri = await generatePartyStatementPdf({
        businessName,
        party: party as any,
        partyType,
        dateRangeLabel,
        entries: filteredEntries,
        summary: {
          ...summary,
          filterLabel: `(${entryTypeLabel})`,
          dateRangeLabel,
        },
      });
      Alert.alert('Statement Downloaded', `PDF statement has been saved.\n${uri}`);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to generate PDF statement.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleShare = async () => {
    if (!party) return;
    setIsGenerating(true);
    try {
      const uri = await generatePartyStatementPdf({
        businessName,
        party: party as any,
        partyType,
        dateRangeLabel,
        entries: filteredEntries,
        summary: {
          ...summary,
          filterLabel: `(${entryTypeLabel})`,
          dateRangeLabel,
        },
      });
      await sharePartyStatementPdf(uri, `${party.name} Statement`);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to share statement.');
    } finally {
      setIsGenerating(false);
    }
  };

  const renderEntryRow = ({ item }: { item: any }) => {
    const isGave =
      item.entryType === 'YOU_GAVE' ||
      (item.entryType === 'OPENING_BALANCE' &&
        (partyType === 'CUSTOMER'
          ? item.openingBalanceType !== 'YOU_GOT'
          : item.openingBalanceType === 'YOU_GAVE'));

    const isGot =
      item.entryType === 'YOU_GOT' ||
      (item.entryType === 'OPENING_BALANCE' &&
        (partyType === 'CUSTOMER'
          ? item.openingBalanceType === 'YOU_GOT'
          : item.openingBalanceType !== 'YOU_GAVE'));

    const dateStr = formatDateDisplay(
      item.occurredAt ? toDateString(new Date(item.occurredAt)) : null,
      'Entry'
    );

    return (
      <View style={styles.entryRow}>
        <View style={styles.entryLeft}>
          <Text style={styles.entryDate}>{dateStr}</Text>
          <Text style={styles.entryDesc} numberOfLines={1}>
            {item.description ||
              (item.entryType === 'OPENING_BALANCE' ? 'Opening Balance' : 'Entry')}
          </Text>
          {item.runningBalanceMinor !== undefined ? (
            <View style={styles.balPill}>
              <Text style={styles.balPillText}>
                Bal. {formatINR(Math.abs(item.runningBalanceMinor))}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.entryRight}>
          <View style={[styles.amountCell, isGave && styles.amountCellGave]}>
            <Text style={[styles.amountText, isGave && styles.amountTextGave]}>
              {isGave ? formatINR(item.amountMinor) : '-'}
            </Text>
          </View>
          <View style={[styles.amountCell, isGot && styles.amountCellGot]}>
            <Text style={[styles.amountText, isGot && styles.amountTextGot]}>
              {isGot ? formatINR(item.amountMinor) : '-'}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        {/* 1. Deep Royal Blue Header */}
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) }]}>
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.backBtn}
              testID="report-modal-back-btn"
            >
              <ArrowLeft size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Report of {party?.name || 'Party'}
            </Text>
          </View>

          {/* Date Filter Row */}
          <View style={styles.dateFilterCard}>
            <TouchableOpacity
              style={styles.dateCol}
              onPress={() => setShowStartPicker(true)}
              activeOpacity={0.7}
              testID="report-start-date-btn"
            >
              <CalendarIcon size={16} color={colors.brandPrimary} />
              <Text style={styles.dateButtonText}>
                {startDate ? formatDateDisplay(startDate) : 'START DATE'}
              </Text>
            </TouchableOpacity>

            <View style={styles.dateDivider} />

            <TouchableOpacity
              style={styles.dateCol}
              onPress={() => setShowEndPicker(true)}
              activeOpacity={0.7}
              testID="report-end-date-btn"
            >
              <CalendarIcon size={16} color={colors.brandPrimary} />
              <Text style={styles.dateButtonText}>
                {endDate ? formatDateDisplay(endDate) : 'END DATE'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Date Preset Chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.presetScroll}>
            {(
              [
                'ALL',
                'TODAY',
                'THIS_WEEK',
                'THIS_MONTH',
                'SINGLE_DATE',
                'CUSTOM',
              ] as ReportDatePreset[]
            ).map((p) => {
              const labelMap: Record<ReportDatePreset, string> = {
                ALL: 'All',
                TODAY: 'Today',
                THIS_WEEK: 'This Week',
                THIS_MONTH: 'This Month',
                SINGLE_DATE: 'Single Date',
                CUSTOM: 'Custom Date',
              };
              const active = datePreset === p;
              return (
                <TouchableOpacity
                  key={p}
                  style={[styles.presetChip, active && styles.presetChipActive]}
                  onPress={() => applyPreset(p)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                    {labelMap[p]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Search & Entry Type Row */}
          <View style={styles.searchFilterRow}>
            <View style={styles.searchBox}>
              <Search size={16} color="#64748B" />
              <TextInput
                placeholder="Search Entries"
                placeholderTextColor="#94A3B8"
                value={searchQuery}
                onChangeText={setSearchQuery}
                style={styles.searchInput}
                testID="report-search-input"
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <X size={16} color="#64748B" />
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              style={styles.typeDropdownBtn}
              onPress={() => setTypeDropdownOpen((v) => !v)}
              activeOpacity={0.8}
              testID="report-type-filter-btn"
            >
              <Text style={styles.typeDropdownText}>{entryTypeLabel}</Text>
              <ChevronDown size={14} color={colors.brandPrimary} />
            </TouchableOpacity>
          </View>

          {/* Entry Type Dropdown Menu */}
          {typeDropdownOpen && (
            <View style={styles.typeDropdownMenu}>
              {(['ALL', 'YOU_GAVE', 'YOU_GOT'] as ReportEntryTypeFilter[]).map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[
                    styles.typeDropdownItem,
                    entryType === t && styles.typeDropdownItemActive,
                  ]}
                  onPress={() => {
                    setEntryType(t);
                    setTypeDropdownOpen(false);
                  }}
                >
                  <Text
                    style={[
                      styles.typeDropdownItemText,
                      entryType === t && styles.typeDropdownItemTextActive,
                    ]}
                  >
                    {t === 'ALL' ? 'ALL' : t === 'YOU_GAVE' ? 'YOU GAVE' : 'YOU GOT'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* 2. Live Dynamic Summary Card */}
        <View style={styles.summaryCard} testID="report-summary-card">
          <View style={styles.summaryTopRow}>
            <Text style={styles.summaryNetLabel}>Net Balance</Text>
            <Text
              style={[
                styles.summaryNetAmount,
                summary.balanceColorType === 'DEBIT' && { color: colors.statusDebit },
                summary.balanceColorType === 'CREDIT' && { color: colors.statusCredit },
              ]}
            >
              {formatINR(summary.netBalanceMinor)}
            </Text>
          </View>

          <View style={styles.summaryDivider} />

          <View style={styles.summaryBottomRow}>
            <View style={styles.summaryCol}>
              <Text style={styles.summarySubLabel}>TOTAL</Text>
              <Text style={styles.summarySubVal}>{summary.entryCount} Entries</Text>
            </View>
            <View style={styles.summaryCol}>
              <Text style={styles.summarySubLabel}>YOU GAVE</Text>
              <Text style={[styles.summarySubVal, { color: colors.statusDebit }]}>
                {formatINR(summary.totalDebitMinor)}
              </Text>
            </View>
            <View style={styles.summaryCol}>
              <Text style={styles.summarySubLabel}>YOU GOT</Text>
              <Text style={[styles.summarySubVal, { color: colors.statusCredit }]}>
                {formatINR(summary.totalCreditMinor)}
              </Text>
            </View>
          </View>
        </View>

        {/* Column Headers */}
        <View style={styles.tableHeaderRow}>
          <Text style={styles.tableHeaderDate}>ENTRIES ({filteredEntries.length})</Text>
          <View style={styles.tableHeaderRight}>
            <Text style={styles.tableHeaderCol}>YOU GAVE</Text>
            <Text style={styles.tableHeaderCol}>YOU GOT</Text>
          </View>
        </View>

        {/* 3. Filtered Entries Preview List */}
        <FlatList
          data={filteredEntries}
          keyExtractor={(item) => item.id}
          renderItem={renderEntryRow}
          contentContainerStyle={[styles.entriesList, { paddingBottom: 110 + insets.bottom }]}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No entries match the selected filters.</Text>
            </View>
          }
        />

        {/* 4. Sticky Bottom Action Bar */}
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <TouchableOpacity
            style={styles.downloadBtn}
            onPress={handleDownload}
            disabled={isGenerating}
            activeOpacity={0.8}
            testID="report-download-btn"
          >
            {isGenerating ? (
              <ActivityIndicator size="small" color={colors.brandPrimary} />
            ) : (
              <>
                <View style={styles.pdfBadge}>
                  <Text style={styles.pdfBadgeText}>PDF</Text>
                </View>
                <Text style={styles.downloadBtnText}>Download</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.shareBtn}
            onPress={handleShare}
            disabled={isGenerating}
            activeOpacity={0.8}
            testID="report-share-btn"
          >
            {isGenerating ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Share2 size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.shareBtnText}>Share</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Date Pickers */}
        {showStartPicker && (
          <View style={styles.pickerOverlay}>
            <DatePicker
              value={startDate || toDateString(new Date())}
              onChange={handleStartDateChange}
              label="Select Start Date"
            />
            <TouchableOpacity
              style={styles.pickerCloseBtn}
              onPress={() => setShowStartPicker(false)}
            >
              <Text style={styles.pickerCloseBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        )}

        {showEndPicker && (
          <View style={styles.pickerOverlay}>
            <DatePicker
              value={endDate || toDateString(new Date())}
              onChange={handleEndDateChange}
              label="Select End Date"
            />
            <TouchableOpacity style={styles.pickerCloseBtn} onPress={() => setShowEndPicker(false)}>
              <Text style={styles.pickerCloseBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  header: {
    backgroundColor: '#0D52BA',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  backBtn: {
    marginRight: spacing.sm,
    padding: 4,
  },
  headerTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 18,
    color: '#FFFFFF',
    flex: 1,
  },
  dateFilterCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    overflow: 'hidden',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  dateCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 8,
  },
  dateDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#CBD5E1',
  },
  dateButtonText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.textPrimary,
  },
  presetScroll: {
    flexDirection: 'row',
    marginBottom: spacing.sm,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    marginRight: 8,
  },
  presetChipActive: {
    backgroundColor: '#FFFFFF',
  },
  presetChipText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#FFFFFF',
  },
  presetChipTextActive: {
    color: '#0D52BA',
    fontFamily: fontFamilies.semiBold,
  },
  searchFilterRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    paddingHorizontal: 10,
    height: 38,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  typeDropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 38,
    gap: 6,
  },
  typeDropdownText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    color: '#0D52BA',
  },
  typeDropdownMenu: {
    position: 'absolute',
    top: 155,
    right: spacing.md,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    paddingVertical: 4,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    zIndex: 100,
    minWidth: 120,
  },
  typeDropdownItem: {
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  typeDropdownItemActive: {
    backgroundColor: '#EFF6FF',
  },
  typeDropdownItemText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: colors.textPrimary,
  },
  typeDropdownItemTextActive: {
    color: '#0D52BA',
    fontFamily: fontFamilies.semiBold,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: spacing.md,
    marginTop: -8,
    borderRadius: radii.lg,
    padding: spacing.md,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: spacing.sm,
  },
  summaryNetLabel: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  summaryNetAmount: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    color: colors.textPrimary,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: spacing.xs,
  },
  summaryBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
  },
  summaryCol: {
    flex: 1,
  },
  summarySubLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#64748B',
    marginBottom: 2,
  },
  summarySubVal: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13,
    color: colors.textPrimary,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  tableHeaderDate: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    color: '#64748B',
  },
  tableHeaderRight: {
    flexDirection: 'row',
    gap: 20,
    marginRight: 8,
  },
  tableHeaderCol: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    color: '#64748B',
    width: 70,
    textAlign: 'right',
  },
  entriesList: {
    paddingHorizontal: spacing.md,
  },
  entryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    padding: spacing.sm,
    marginVertical: 4,
  },
  entryLeft: {
    flex: 1,
  },
  entryDate: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13,
    color: colors.textPrimary,
  },
  entryDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  balPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    borderRadius: radii.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 4,
  },
  balPillText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    color: '#475569',
  },
  entryRight: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  amountCell: {
    width: 76,
    paddingVertical: 6,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  amountCellGave: {
    backgroundColor: '#FEF2F2',
  },
  amountCellGot: {
    backgroundColor: '#ECFDF5',
  },
  amountText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    color: '#94A3B8',
  },
  amountTextGave: {
    color: colors.statusDebit,
  },
  amountTextGot: {
    color: colors.statusCredit,
  },
  emptyContainer: {
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    color: '#64748B',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    flexDirection: 'row',
    gap: spacing.md,
  },
  downloadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: '#0D52BA',
    backgroundColor: '#FFFFFF',
    gap: 8,
  },
  pdfBadge: {
    backgroundColor: '#0D52BA',
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  pdfBadgeText: {
    fontFamily: fontFamilies.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  downloadBtnText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    color: '#0D52BA',
  },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: radii.md,
    backgroundColor: '#0D52BA',
  },
  shareBtnText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  pickerOverlay: {
    position: 'absolute',
    top: 100,
    left: 20,
    right: 20,
    backgroundColor: '#FFFFFF',
    padding: spacing.md,
    borderRadius: radii.lg,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    zIndex: 200,
  },
  pickerCloseBtn: {
    marginTop: spacing.sm,
    alignItems: 'center',
    padding: spacing.sm,
  },
  pickerCloseBtnText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
});
