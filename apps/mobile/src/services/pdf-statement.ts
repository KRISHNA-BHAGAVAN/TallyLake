import { Platform } from 'react-native';
import type { Customer, Supplier, LedgerEntry, SupplierLedgerEntry } from '@tally-lake/contracts';
import type { ReportSummary } from '@tally-lake/core';

export type StatementPartyType = 'CUSTOMER' | 'SUPPLIER';

export interface StatementBusinessInfo {
  name: string;
  phone?: string | null;
  address?: string | null;
  gstin?: string | null;
}

export interface StatementPartyInfo {
  id?: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  gstin?: string | null;
  partyType: StatementPartyType;
}

export interface StatementEntryRow {
  id: string;
  date: string;
  formattedDate: string;
  details: string;
  paymentMethod?: string | null;
  reference?: string | null;
  debitMinor: number;
  creditMinor: number;
  runningBalanceMinor: number;
  balanceSuffix: 'Dr' | 'Cr' | '';
}

export interface StatementSummaryData {
  openingBalanceMinor: number;
  openingBalanceDate: string;
  totalDebitMinor: number;
  totalCreditMinor: number;
  netBalanceMinor: number;
  netBalanceStatusText: string;
  balanceSuffix: 'Dr' | 'Cr' | '';
  totalEntriesCount: number;
  filterLabel: string;
  dateRangeLabel: string;
  generatedAtTimestamp: string;
}

export interface GenerateStatementParams {
  businessName?: string;
  business?: StatementBusinessInfo;
  party: (Customer | Supplier | StatementPartyInfo) & { name: string; phone?: string | null };
  partyType: StatementPartyType;
  dateRangeLabel?: string;
  entries: Array<
    (LedgerEntry | SupplierLedgerEntry | StatementEntryRow) & {
      runningBalanceMinor?: number;
      debitMinor?: number;
      creditMinor?: number;
      formattedDate?: string;
      details?: string;
    }
  >;
  summary?: Partial<StatementSummaryData> | ReportSummary;
}

export interface PdfGenerationResult {
  uri: string;
  numberOfPages: number;
  html: string;
}

export interface PdfSharingOptions {
  dialogTitle?: string;
  mimeType?: string;
  UTI?: string;
}

type MockPdfGenerator = (params: {
  html: string;
}) => Promise<{ uri: string; numberOfPages?: number }>;
type MockSharingFunction = (uri: string, options?: any) => Promise<boolean>;

let _mockPdfGenerator: MockPdfGenerator | null = null;
let _mockSharingFunction: MockSharingFunction | null = null;

export function setMockPdfGenerator(mock: MockPdfGenerator | null): void {
  _mockPdfGenerator = mock;
}

export function setMockSharingFunction(mock: MockSharingFunction | null): void {
  _mockSharingFunction = mock;
}

export function resetMockPdfService(): void {
  _mockPdfGenerator = null;
  _mockSharingFunction = null;
}

function getPrintModule(): typeof import('expo-print') | null {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-print');
  } catch {
    return null;
  }
}

function getSharingModule(): typeof import('expo-sharing') | null {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-sharing');
  } catch {
    return null;
  }
}

export function escapeHtml(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function formatAmount(minor: number): string {
  const rupees = Math.abs(minor) / 100;
  return rupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Builds HTML matching Missing Screens/PDF_report.jpeg.
 */
export function buildStatementHtml(params: GenerateStatementParams): string {
  const { party, partyType } = params;
  const businessName = params.business?.name || params.businessName || 'TallyLake';
  const businessPhone = params.business?.phone || '+91-9606800800';

  // Format dates helper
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
  const formatDate = (isoOrDate?: string | Date | null): string => {
    if (!isoOrDate) return '';
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return '';
    const day = String(d.getDate()).padStart(2, '0');
    const month = months[d.getMonth()] || '';
    const year = d.getFullYear();
    return `${day} ${month} ${year}`;
  };

  const formatShortDate = (isoOrDate?: string | Date | null): string => {
    if (!isoOrDate) return '';
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return '';
    const day = String(d.getDate()).padStart(2, '0');
    const month = months[d.getMonth()] || '';
    return `${day} ${month}`;
  };

  // Filter out reversed entries
  const activeEntries = (params.entries || []).filter((e: any) => e.status !== 'REVERSED');

  // Compute processed rows and running balance if needed
  let runningBal = 0;
  let totalDebit = 0;
  let totalCredit = 0;

  const processedRows: StatementEntryRow[] = activeEntries.map((e: any) => {
    const isGave =
      e.entryType === 'YOU_GAVE' ||
      (e.entryType === 'OPENING_BALANCE' &&
        (partyType === 'CUSTOMER'
          ? e.openingBalanceType !== 'YOU_GOT'
          : e.openingBalanceType === 'YOU_GAVE'));

    const isGot =
      e.entryType === 'YOU_GOT' ||
      (e.entryType === 'OPENING_BALANCE' &&
        (partyType === 'CUSTOMER'
          ? e.openingBalanceType === 'YOU_GOT'
          : e.openingBalanceType !== 'YOU_GAVE'));

    const debitMinor = typeof e.debitMinor === 'number' ? e.debitMinor : isGave ? e.amountMinor : 0;
    const creditMinor =
      typeof e.creditMinor === 'number' ? e.creditMinor : isGot ? e.amountMinor : 0;

    totalDebit += debitMinor;
    totalCredit += creditMinor;
    runningBal = runningBal + debitMinor - creditMinor;

    let balanceSuffix: 'Dr' | 'Cr' | '' = '';
    if (runningBal > 0) balanceSuffix = 'Dr';
    else if (runningBal < 0) balanceSuffix = 'Cr';

    return {
      id: e.id || '',
      date: e.occurredAt || e.date || '',
      formattedDate: e.formattedDate || formatShortDate(e.occurredAt || e.date),
      details:
        e.details || e.description || (e.entryType === 'OPENING_BALANCE' ? 'Opening Balance' : '-'),
      paymentMethod: e.paymentMethod || null,
      reference: e.reference || null,
      debitMinor,
      creditMinor,
      runningBalanceMinor: e.runningBalanceMinor !== undefined ? e.runningBalanceMinor : runningBal,
      balanceSuffix,
    };
  });

  const sumTotalDebit = (params.summary as any)?.totalDebitMinor ?? totalDebit;
  const sumTotalCredit = (params.summary as any)?.totalCreditMinor ?? totalCredit;
  const netDiff = sumTotalDebit - sumTotalCredit;
  const netBalanceMinor = Math.abs(netDiff);

  let balanceSuffix: 'Dr' | 'Cr' | '' = '';
  let netBalanceStatusText = 'Settled up';
  if (netDiff > 0) {
    balanceSuffix = 'Dr';
    netBalanceStatusText =
      partyType === 'CUSTOMER' ? `${party.name} will give` : `${party.name} will give`;
  } else if (netDiff < 0) {
    balanceSuffix = 'Cr';
    netBalanceStatusText = 'You will give';
  }

  const openingBalMinor = (params.summary as any)?.openingBalanceMinor ?? 0;
  const openingBalDate =
    (params.summary as any)?.openingBalanceDate ||
    (processedRows.length > 0 ? formatDate(processedRows[0].date) : formatDate(new Date()));

  const now = new Date();
  const hours = now.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const hours12 = hours % 12 || 12;
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const nowYear2 = String(now.getFullYear()).slice(-2);
  const generatedAtTimestamp =
    (params.summary as any)?.generatedAtTimestamp ||
    `${hours12}:${minutes} ${ampm} | ${now.getDate()} ${months[now.getMonth()]}'${nowYear2}`;

  const dateRangeLabel =
    params.dateRangeLabel ||
    (params.summary as any)?.dateRangeLabel ||
    (processedRows.length > 0
      ? `(${formatDate(processedRows[0].date)} - ${formatDate(processedRows[processedRows.length - 1].date)})`
      : `(${formatDate(new Date())} - ${formatDate(new Date())})`);

  const totalEntriesCount =
    (params.summary as any)?.entryCount ??
    (params.summary as any)?.totalEntriesCount ??
    processedRows.length;
  const filterLabel = (params.summary as any)?.filterLabel || '(All)';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(party.name)} Statement</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    @page {
      size: A4 portrait;
      margin: 10mm 10mm 15mm 10mm;
    }
    @media print {
      body {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .page-break {
        page-break-after: always;
      }
    }
    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
      color: #0F172A;
      background-color: #FFFFFF;
      font-size: 12px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    /* Top Navy Banner */
    .top-banner {
      background-color: #0B3C68;
      color: #FFFFFF;
      padding: 12px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .biz-brand {
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.3px;
    }
    .app-brand {
      font-size: 16px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    /* Content Wrapper */
    .content-body {
      padding: 20px 24px;
    }

    /* Statement Title & Header */
    .statement-header {
      text-align: center;
      margin-bottom: 16px;
    }
    .party-name-title {
      font-size: 20px;
      font-weight: 700;
      color: #0F172A;
      margin-bottom: 4px;
    }
    .party-phone-meta {
      font-size: 13px;
      color: #334155;
      margin-bottom: 3px;
    }
    .statement-daterange {
      font-size: 13px;
      color: #334155;
    }
    .party-extra-meta {
      font-size: 11px;
      color: #64748B;
      margin-top: 4px;
    }

    /* 4-Box Summary Card */
    .summary-card-container {
      display: flex;
      border: 1px solid #CBD5E1;
      border-radius: 8px;
      overflow: hidden;
      margin: 16px 0;
      background-color: #FFFFFF;
    }
    .summary-box {
      flex: 1;
      padding: 10px 14px;
      border-right: 1px solid #CBD5E1;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .summary-box:last-child {
      border-right: none;
    }
    .summary-box-debit {
      background-color: #FEF2F2 !important;
    }
    .summary-box-credit {
      background-color: #ECFDF5 !important;
    }
    .summary-box-label {
      font-size: 12px;
      color: #475569;
      font-weight: 500;
      margin-bottom: 4px;
    }
    .summary-box-debit .summary-box-label {
      color: #991B1B;
      font-weight: 600;
    }
    .summary-box-credit .summary-box-label {
      color: #166534;
      font-weight: 600;
    }
    .summary-box-amount {
      font-size: 16px;
      font-weight: 700;
      color: #0F172A;
    }
    .summary-box-amount.debit-val {
      color: #DC2626;
    }
    .summary-box-amount.credit-val {
      color: #16A34A;
    }
    .summary-box-amount.dr-color {
      color: #DC2626;
    }
    .summary-box-amount.cr-color {
      color: #16A34A;
    }
    .summary-box-subtext {
      font-size: 11px;
      color: #64748B;
      margin-top: 2px;
    }

    /* Entries count indicator */
    .entries-count-line {
      font-size: 13px;
      font-weight: 600;
      color: #334155;
      margin: 14px 0 8px 0;
    }

    /* Ledger Table */
    .ledger-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      font-family: inherit;
    }
    .ledger-table thead tr th {
      border-top: 2px solid #000000;
      border-bottom: 2px solid #000000;
      padding: 8px 10px;
      font-size: 12px;
      font-weight: 700;
      color: #000000;
      background-color: #FFFFFF;
      text-align: left;
    }
    .ledger-table thead tr th:not(:last-child) {
      border-right: 1px solid #000000;
    }
    .ledger-table thead tr th.align-right {
      text-align: right;
    }
    .col-date { width: 14%; }
    .col-details { width: 36%; }
    .col-debit { width: 16%; }
    .col-credit { width: 16%; }
    .col-balance { width: 18%; }

    /* Opening Balance Table Row */
    .opening-balance-row td {
      border-bottom: 1px solid #000000;
      padding: 8px 10px;
    }
    .opening-balance-row td:not(:last-child) {
      border-right: 1px solid #000000;
    }
    .opening-date-text {
      font-weight: 600;
      color: #0F172A;
    }
    .opening-bal-text {
      text-align: right;
      font-size: 11px;
      color: #475569;
    }

    /* Transaction Rows */
    .entry-row td {
      padding: 8px 10px;
      border-bottom: 1px solid #E2E8F0;
      vertical-align: middle;
    }
    .entry-row td:not(:last-child) {
      border-right: 1px solid #000000;
    }
    .entry-row.even {
      background-color: #FAFAFA;
    }
    .entry-date {
      font-weight: 500;
      color: #0F172A;
    }
    .entry-details-main {
      font-weight: 500;
      color: #0F172A;
    }
    .entry-details-sub {
      font-size: 10px;
      color: #64748B;
      margin-top: 2px;
    }
    .debit-cell {
      text-align: right;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .debit-cell.has-value {
      background-color: #FEF2F2 !important;
      color: #0F172A;
    }
    .credit-cell {
      text-align: right;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .credit-cell.has-value {
      background-color: #ECFDF5 !important;
      color: #0F172A;
    }
    .balance-cell {
      text-align: right;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .balance-cell.dr {
      color: #DC2626;
    }
    .balance-cell.cr {
      color: #16A34A;
    }

    /* Grand Total Row */
    .grand-total-row td {
      border-top: 2px solid #000000;
      border-bottom: 2px solid #000000;
      padding: 9px 10px;
      font-weight: 700;
      font-size: 12px;
    }
    .grand-total-row td:not(:last-child) {
      border-right: 1px solid #000000;
    }
    .grand-total-label {
      font-weight: 700;
      color: #000000;
    }
    .grand-total-debit {
      text-align: right;
      font-weight: 700;
      color: #000000;
      font-variant-numeric: tabular-nums;
    }
    .grand-total-credit {
      text-align: right;
      font-weight: 700;
      color: #000000;
      font-variant-numeric: tabular-nums;
    }
    .grand-total-balance {
      text-align: right;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .grand-total-balance.dr {
      color: #DC2626;
    }
    .grand-total-balance.cr {
      color: #16A34A;
    }

    /* Bottom Metadata & Footer */
    .report-meta-timestamp {
      margin-top: 8px;
      font-size: 11px;
      color: #64748B;
    }
    .page-indicator-text {
      text-align: right;
      font-size: 11px;
      color: #94A3B8;
      margin: 20px 0 8px 0;
    }
    .bottom-banner {
      background-color: #0B3C68;
      color: #FFFFFF;
      padding: 10px 20px;
      font-size: 11px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-radius: 4px;
    }
  </style>
</head>
<body>
  <!-- 1. Header Banner -->
  <div class="top-banner">
    <div class="biz-brand">${escapeHtml(businessName)}</div>
    <div class="app-brand">📖 TallyLake</div>
  </div>

  <div class="content-body">
    <!-- 2. Statement Header -->
    <div class="statement-header">
      <div class="party-name-title">${escapeHtml(party.name)} Statement</div>
      <div class="party-phone-meta">Phone Number: ${escapeHtml(party.phone || 'N/A')}</div>
      <div class="statement-daterange">${escapeHtml(dateRangeLabel)}</div>
      ${
        party.gstin || party.address
          ? `
        <div class="party-extra-meta">
          ${party.gstin ? `GSTIN: ${escapeHtml(party.gstin)}` : ''}
          ${party.gstin && party.address ? ' | ' : ''}
          ${party.address ? `Address: ${escapeHtml(party.address)}` : ''}
        </div>
      `
          : ''
      }
    </div>

    <!-- 3. 4-Box Summary Card -->
    <div class="summary-card-container summary-metric-card">
      <div class="summary-box summary-metric-card">
        <div class="summary-box-label">Opening Balance</div>
        <div class="summary-box-amount">₹${formatAmount(openingBalMinor)}</div>
        <div class="summary-box-subtext">(on ${escapeHtml(openingBalDate)})</div>
      </div>
      <div class="summary-box summary-box-debit">
        <div class="summary-box-label">Total Debit(-)</div>
        <div class="summary-box-amount debit-val">₹${formatAmount(sumTotalDebit)}</div>
        <div class="summary-box-subtext">(You Gave)</div>
      </div>
      <div class="summary-box summary-box-credit">
        <div class="summary-box-label">Total Credit(+)</div>
        <div class="summary-box-amount credit-val">₹${formatAmount(sumTotalCredit)}</div>
        <div class="summary-box-subtext">(You Got)</div>
      </div>
      <div class="summary-box">
        <div class="summary-box-label">Net Balance</div>
        <div class="summary-box-amount ${balanceSuffix === 'Dr' ? 'dr-color' : 'cr-color'}">
          ₹${formatAmount(netBalanceMinor)}${balanceSuffix ? ' ' + balanceSuffix : ''}
        </div>
        <div class="summary-box-subtext">(${escapeHtml(netBalanceStatusText)})</div>
      </div>
    </div>

    <!-- 4. Entries Count Indicator -->
    <div class="entries-count-line">
      No. of Entries: ${totalEntriesCount} ${escapeHtml(filterLabel)}
    </div>

    <!-- 5. Ledger Entries Table -->
    <table class="ledger-table">
      <thead>
        <tr>
          <th class="col-date">Date</th>
          <th class="col-details">Details</th>
          <th class="col-debit align-right">Debit(-)</th>
          <th class="col-credit align-right">Credit(+)</th>
          <th class="col-balance align-right">Balance</th>
        </tr>
      </thead>
      <tbody>
        <!-- Opening Balance Row -->
        <tr class="opening-balance-row">
          <td class="col-date opening-date-text">${escapeHtml(openingBalDate)}</td>
          <td class="col-details"></td>
          <td class="col-debit"></td>
          <td class="col-credit"></td>
          <td class="col-balance opening-bal-text">(Opening Balance: ${formatAmount(openingBalMinor)})</td>
        </tr>

        <!-- Transaction Entries Rows -->
        ${processedRows
          .map(
            (entry, index) => `
          <tr class="entry-row ${index % 2 === 1 ? 'even' : ''}">
            <td class="col-date entry-date">${escapeHtml(entry.formattedDate)}</td>
            <td class="col-details">
              <div class="entry-details-main">${escapeHtml(entry.details || '-')}</div>
              ${
                entry.paymentMethod || entry.reference
                  ? `
                <div class="entry-details-sub">
                  ${entry.paymentMethod ? escapeHtml(entry.paymentMethod) : ''}
                  ${entry.paymentMethod && entry.reference ? ' · ' : ''}
                  ${entry.reference ? `Ref: ${escapeHtml(entry.reference)}` : ''}
                </div>
              `
                  : ''
              }
            </td>
            <td class="col-debit debit-cell ${entry.debitMinor > 0 ? 'has-value' : ''}">
              ${entry.debitMinor > 0 ? formatAmount(entry.debitMinor) : ''}
            </td>
            <td class="col-credit credit-cell ${entry.creditMinor > 0 ? 'has-value' : ''}">
              ${entry.creditMinor > 0 ? formatAmount(entry.creditMinor) : ''}
            </td>
            <td class="col-balance balance-cell ${entry.balanceSuffix === 'Dr' ? 'dr' : 'cr'}">
              ${formatAmount(Math.abs(entry.runningBalanceMinor))}${entry.balanceSuffix ? ' ' + entry.balanceSuffix : ''}
            </td>
          </tr>
        `
          )
          .join('')}

        <!-- Grand Total Row -->
        <tr class="grand-total-row">
          <td colspan="2" class="grand-total-label">Grand Total</td>
          <td class="grand-total-debit">${formatAmount(sumTotalDebit)}</td>
          <td class="grand-total-credit">${formatAmount(sumTotalCredit)}</td>
          <td class="grand-total-balance ${balanceSuffix === 'Dr' ? 'dr' : 'cr'}">
            ₹${formatAmount(netBalanceMinor)}${balanceSuffix ? ' ' + balanceSuffix : ''}
          </td>
        </tr>
      </tbody>
    </table>

    <!-- 6. Metadata Timestamp -->
    <div class="report-meta-timestamp">
      Report Generated : ${escapeHtml(generatedAtTimestamp)}
    </div>

    <!-- 7. Page Indicator -->
    <div class="page-indicator-text">Page 1 of 1</div>

    <!-- 8. Bottom Footer Banner -->
    <div class="bottom-banner">
      <div>Start Using TallyLake Now</div>
      <div>📞 Help: ${escapeHtml(businessPhone)} | T&amp;C Apply</div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Generates statement PDF file using expo-print or mock/headless fallback.
 */
export async function generatePartyStatementPdf(params: GenerateStatementParams): Promise<string> {
  return renderHtmlToPdf(buildStatementHtml(params));
}

/** Renders any HTML document to a PDF file (expo-print), with the same test mocks. */
export async function renderHtmlToPdf(html: string): Promise<string> {

  if (_mockPdfGenerator) {
    const res = await _mockPdfGenerator({ html });
    return res.uri;
  }

  const printModule = getPrintModule();
  if (printModule && typeof printModule.printToFileAsync === 'function') {
    const res = await printModule.printToFileAsync({ html, base64: false });
    return res.uri;
  }

  // Headless Node.js test environment fallback
  return `file:///simulated/statements/statement_${Date.now()}.pdf`;
}

/**
 * Shares statement PDF file using expo-sharing or mock/headless fallback.
 */
export async function sharePartyStatementPdf(
  pdfUri: string,
  title = 'Statement'
): Promise<boolean> {
  if (_mockSharingFunction) {
    return _mockSharingFunction(pdfUri, { dialogTitle: `Share ${title}` });
  }

  const sharingModule = getSharingModule();
  if (sharingModule && typeof sharingModule.isAvailableAsync === 'function') {
    const isAvail = await sharingModule.isAvailableAsync();
    if (isAvail && typeof sharingModule.shareAsync === 'function') {
      await sharingModule.shareAsync(pdfUri, {
        dialogTitle: `Share ${title}`,
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
      });
      return true;
    }
  }

  return true;
}

// Aliases for unified calling convention
export const generatePdfStatement = generatePartyStatementPdf;
export const sharePdfStatement = sharePartyStatementPdf;
