# Project: TallyLake Mobile UI/UX & Sub-Customer Architecture

## Architecture
- **Architecture Pattern**: Offline-First Mobile Client with Hosted Synchronization.
- **Local Source of Truth**: Mobile SQLite (`expo-sqlite`, `tallylake.db`) storing Customers, Ledger Entries, Payments, Payment Allocations, Cashbook, and Expenses.
- **Pure Domain Engine**: `@tally-lake/core` (`packages/core/src/`) hosting pure math: hierarchy validations, consolidated balance summaries, payment allocations, ledger running balances, and paise/rupee currency formatting.
- **Contracts & Validation**: `@tally-lake/contracts` (`packages/contracts/src/`) providing Zod schemas for runtime validation of customer creation, transactions, and payment allocations.
- **Design System & Theme**: `@tally-lake/config` (`packages/config/src/tokens.ts`) and `@tally-lake/mobile` theme tokens hosting Segoe UI typography and strict financial semantic color palette.
- **Application Shell**: Expo Router (`apps/mobile/src/app/`) with dynamic safe area insets (`react-native-safe-area-context`) for Android status bar and navigation bars.

---

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | F01: Strict Two-Level Customer Hierarchy | Validate parent-child relationship (parent has no parent; child cannot have children; prevent self/circular parenting) | M1 | Survey / Architecture Doc §1 |
| 2 | F02: Prevention of Multi-Level Nesting & Cross-Tenant | Reject attempts to add sub-customers under an existing sub-customer or link across businesses | M1 | Survey / Architecture Doc §1.1 |
| 3 | F03: Sub-Customer Creation Logic | Domain validation and factory for creating sub-customers linked to eligible parent | M1 | Survey / Spec Doc §3.1 |
| 4 | F04: Independent Ledger Separation | Ensure sub-customer transactions post strictly to sub-customer ledger; no duplication to parent ledger | M1, M2 | Survey / Architecture Doc §2.1 |
| 5 | F05: Consolidated Financial Summary | Gross outstanding = parent balance + sum(sub-customer balances); Net consolidated due = Gross - unallocated credits (preserving advance signs) | M1 | Survey / Architecture Doc §3.1 |
| 6 | F06: Opening Balance Sign Correction | Differentiate debit (receivable) vs credit (advance) in `calculateCustomerBalance` | M1 | Survey / Bug in ledger.ts:29 |
| 7 | F07: Unallocated Parent Payment Recording | Record parent payments defaulting to unallocated credits without changing sub-customer ledgers | M1, M2 | Survey / Architecture Doc §4.1 |
| 8 | F08: Manual Payment Allocation | Support allocating parent payments across sub-customers with validation of amounts | M1, M2 | Survey / Architecture Doc §4.2 |
| 9 | F09: Automatic Oldest-First Allocation | Optional automatic allocation ordering outstanding sub-customer debts by oldest date | M1 | Survey / Architecture Doc §4.3 |
| 10 | F10: Real-Date Allocation Ordering | Replace dummy `new Date()` with real ledger transaction/due dates in allocation workflows | M2 | Survey / Bug in consolidated.tsx:73 |
| 11 | F11: Atomic Payment Allocation SQLite Persistence | Replace crashing `INSERT INTO payments` with atomic update/upsert in `saveLocalPayment` | M2 | Survey / Bug in local-queries.ts:277 |
| 12 | F12: Customer Conversion (Independent to Sub-Customer) | Convert independent customer to sub-customer of an existing parent while preserving historical ledger data | M2, M5 | Survey / Architecture Doc §5.1 |
| 13 | F13: Re-Parenting & Independence Conversion | Re-assign sub-customer to a new parent or make independent without loss of ledger history | M2, M5 | Survey / Architecture Doc §5.2 |
| 14 | F14: Ledger History Invariant Preservation | Invariants guaranteeing all past transactions, timestamps, and running balances remain intact on conversion | M1, M2 | Survey / Architecture Doc §5.3 |
| 15 | F15: Offline Khata Ledger Workflows | Reliable offline 'You Gave' and 'You Got' transaction entry, balance updates, and running balance calculation | M2, M5 | Survey / Spec Doc §2.1 |
| 16 | F16: Offline Cashbook Storage & Queries | SQLite schema and operations for cash in/cash out tracking and running cash balance | M2, M5 | Survey / R5 |
| 17 | F17: Offline Expense Management | SQLite schema and operations for business expense records and categorization | M2, M5 | Survey / R5 |
| 18 | F18: Offline Financial Reports Generation | Generate customer statements, cashbook summaries, and expense breakdowns locally from SQLite | M2, M5 | Survey / R5 |
| 19 | F19: Device Contact Picker Integration | Add `expo-contacts` with `READ_CONTACTS` permission to allow selecting from phone contacts | M4 | Survey / R3 |
| 20 | F20: Dual Customer Creation UX | Provide both "Pick from Contacts" and "Enter Manually" options in customer creation UI | M4 | Survey / R3 |
| 21 | F21: Indian Phone Normalization & Validation | Clean, format (+91), and validate 10-digit mobile phone numbers | M4 | Survey / R3 |
| 22 | F22: Dynamic Android Safe Area Insets | Use `useSafeAreaInsets` across all headers, status bar, modals, bottom bars, and tab bars | M3 | Survey / R1 |
| 23 | F23: Segoe UI Typography & Standard Mobile Scale | Install `expo-font`, bundle Segoe UI fonts, configure in tokens, and enforce standard readable scale | M3 | Survey / R2 |
| 24 | F24: Strict Red/Green Semantic Color Isolation | Restrict green and red exclusively to credit and debit financial indicators; neutralize other UI elements | M3 | Survey / R2 |
| 25 | F25: Form Input Validation & Inline Feedback | Reusable input component with inline error captions and Zod contract integration | M3, M4 | Survey / R2 |
| 26 | F26: Automated Unit & Integration Testing | Comprehensive test suite for hierarchy, allocations, SQLite data layer, offline bookkeeping, and layout | M1, M2, M6 | Survey / R4, R5 |
| 27 | F27: Supplier Contracts & Data Models | Zod schemas and sync types for Suppliers and Supplier Ledger Entries | M7 | Missing Screens / Inside_Supplier |
| 28 | F28: Supplier Pure Ledger Accounting Math | `calculateSupplierBalance` (Closing due = Opening due + You Got - You Gave) & running balances | M7 | Missing Screens / Inside_Supplier |
| 29 | F29: SQLite Supplier Storage Layer | `suppliers` and `supplier_ledger_entries` tables, CRUD queries, dashboard payable totals | M7 | Missing Screens / suppliers_view |
| 30 | F30: Customer ↔ Supplier Role Conversion | Convert customer to supplier or vice-versa, preserving historical ledger entries safely | M7, M8 | Missing Screens / customer-to-supplier-setting |
| 31 | F31: Structured Address Contracts & Schema | 5-part address (flat/building, area, pincode, city, state) + shipping checkbox + GSTIN | M8 | Missing Screens / customer-address-form |
| 32 | F32: Customer Address Form UI | Billing & shipping address form with validation, save action, and autofill | M8 | Missing Screens / customer-address-form |
| 33 | F33: Extended Customer Profile Screen | Dedicated profile with avatar, contact info, GSTIN, Change to Supplier, SMS language, Delete | M8 | Missing Screens / customer-profile |
| 34 | F34: Customer-to-Supplier Bottom Sheet Modal | Modal confirmation transferring customer entries safely to supplier section | M8 | Missing Screens / customer-to-supplier-setting |
| 35 | F35: Dual-Party Navigation Tabs | Top sub-tabs: CUSTOMERS and SUPPLIERS in parties view | M9 | Missing Screens / customers-view, suppliers_view |
| 36 | F36: Parties Summary Metric Card | Combined "You will give" vs "You will get" card with quick "View Reports" button | M9 | Missing Screens / customers-view, suppliers_view |
| 37 | F37: Parties Search, Filters & Cashbook Shortcut | Search input with inline filters button, relative activity recency, and Cashbook button | M9 | Missing Screens / customers-view |
| 38 | F38: Suppliers List View & Add Supplier FAB | Supplier list items with recency, payable balance, Request button, and Add Supplier FAB | M9 | Missing Screens / suppliers_view |
| 39 | F39: Inside Supplier Ledger Screen | Supplier header, net balance card, report button (no reminder/SMS), entries table, Gave/Got CTAs | M9 | Missing Screens / Inside_Supplier |
| 40 | F40: Custom Financial Calculator Keypad | 20-key calculator keypad on You Gave and You Got screens with inline expression evaluation | M10 | Missing Screens / You Gave, You Got |
| 41 | F41: Entry Details Screen | Dedicated receipt screen with party info, timestamp, amount, note, running balance, SMS card, Delete/Share | M10 | Missing Screens / Entry_or_Transaction_view |
| 42 | F42: Transaction Edit Mode | Support updating existing ledger transactions in `transaction.tsx` via EDIT ENTRY link | M10 | Missing Screens / Entry_or_Transaction_view |
| 43 | F43: Report Options & Filters Screen | Date range picker, All/Gave/Got filter, search entries, live balance summary, Download/Share CTAs | M11 | Missing Screens / supplier_report_option_view |
| 44 | F44: Enhanced Printable PDF Statement | 4-box summary metrics, phone & date range header, colored debit/credit columns, grand totals | M11 | Missing Screens / PDF_report |
| 45 | F45: Customer SMS Settings Screen | Screen with toggle switch to send free SMS on each entry via SIM card | M11 | Missing Screens / send-free-sms |
| 46 | F46: Global SMS & SIM Slot Settings | SIM card selector modal (Sim 1 vs Sim 2), carrier benefits list, and localized template preview | M11 | Missing Screens / sms-setting-preview, switch-sms-sim |
| 47 | F47: Transaction Entry Free SMS Builder | Template message builder in `@tally-lake/core/src/reminders.ts` for new entry SMS dispatch | M11 | Missing Screens / Entry_or_Transaction_view |
| 48 | F48: Automated Unit & Integration Testing | Comprehensive test coverage for all new/modified services, models, calculations, and components | M7, M8, M9, M10, M11, M12 | Survey / R4 |
| 49 | F49: E2E Verification & Forensic Audit | Verification across all 15 screens, 100% tests passing, 0 type errors, clean audit verdict | M12 | Survey / AC |

---

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Core Domain Math & Ledger Invariant Fixes | Fix opening balance signs in `ledger.ts`, fix net consolidated balance clamping in `hierarchy.ts`, verify payment allocations in `allocation.ts`, expand unit tests (57 tests pass, 10k fuzz pass) | None | DONE |
| M2 | Local SQLite Database, Offline Bookkeeping & Payment Persistence | Add Cashbook & Expense tables in `sqlite.ts`, fix `saveLocalPayment` SQLite collision in `local-queries.ts`, real-date auto-allocation querying, conversion queries, offline reports queries (136 tests pass) | M1 | DONE |
| M3 | Mobile Design System, Android Safe Area & Color Isolation | Dynamic `useSafeAreaInsets` on all headers/tabs/action bars, Segoe UI font loading & tokens, semantic red/green color restrictions, standardized mobile typography | None | DONE |
| M4 | Contact Picker, Dual Customer Entry & Form Validation System | `expo-contacts` integration with `READ_CONTACTS`, dual entry UI ("Contacts" vs "Manual"), phone normalization, reusable `Input` with inline error feedback & Zod schemas | M3 | DONE |
| M5 | Sub-Customer Hierarchy Views, Payment Allocation UI & Offline Bookkeeping | Parent-child views, consolidated summary card, payment allocation modal with auto/manual distribution, customer conversion UI, Cashbook & Expense screens | M1, M2, M3, M4 | DONE |
| M6 | Final Verification: 100% E2E Test Suite & Adversarial Hardening | Phase 1: Pass 100% of Tiers 1-4 tests from E2E Testing Track (`TEST_READY.md`). Phase 2: Tier 5 Adversarial Coverage Hardening | M1, M2, M3, M4, M5, E2E Track | DONE |
| M7 | Suppliers & Dual-Party Ledger Engine | Supplier contracts, pure ledger math (`calculateSupplierBalance`), SQLite tables (`suppliers`, `supplier_ledger_entries`), queries, and Customer ↔ Supplier role conversion | M1, M2 | DONE |
| M8 | Structured Address, Profile & Customer/Supplier Settings | 5-part address schema + validation, Customer Address form UI, Customer Profile screen, Customer-to-Supplier bottom sheet modal | M7 | DONE |
| M9 | Parties View & Inside Supplier Screen | Top tabs (Customers/Suppliers), Give/Get summary card, Filters button, Cashbook shortcut, Suppliers list, Inside Supplier ledger screen | M7, M8 | DONE |
| M10 | Entry Details, Transaction Edit & Calculator Keypad | 20-key inline financial calculator keypad on You Gave/Got, Entry Details screen, Transaction edit mode | M7, M9 | DONE |
| M11 | Report Options, PDF Generation & Free SIM SMS Reminders | Report options filter screen, enhanced 4-metric PDF statement, Customer & Global SMS settings, SIM slot selector modal, entry SMS template | M7, M10 | DONE |
| M12 | Final Verification & Forensic Audit for Missing Screens | End-to-end integration tests, 100% test pass rate, typecheck across all packages, clean forensic integrity audit | M7, M8, M9, M10, M11 | DONE |

---

## Interface Contracts

### 1. Core Domain Engine (`@tally-lake/core`)
```ts
// packages/core/src/ledger.ts
export function calculateCustomerBalance(entries: LedgerEntry[]): CustomerBalance;
// Corrected invariant:
// If entry.type === 'OPENING_BALANCE':
// If entry.openingBalanceType === 'YOU_GAVE' -> increases receivable (adds to balance)
// If entry.openingBalanceType === 'YOU_GOT' -> decreases receivable / increases advance (subtracts from balance)

// packages/core/src/hierarchy.ts
export function calculateParentConsolidatedSummary(params: {
  parentBalanceMinor: number;
  subCustomerBalancesMinor: number[];
  unallocatedCreditsMinor: number;
}): ParentConsolidatedSummary;
// Invariant:
// grossConsolidatedOutstandingMinor = parentBalanceMinor + sum(subCustomerBalancesMinor)
// netConsolidatedDueMinor = grossConsolidatedOutstandingMinor - unallocatedCreditsMinor (signed integer, not clamped to 0)

// packages/core/src/allocation.ts
export function allocatePaymentOldestFirst(params: {
  paymentAmountMinor: number;
  outstandingDebts: Array<{ id: string; amountDueMinor: number; dueOrOccurredDate: string }>;
}): PaymentAllocationResult;
```

### 2. Local SQLite Storage Layer (`apps/mobile/src/db/`)
```ts
// apps/mobile/src/db/local-queries.ts
export async function saveLocalPayment(db: SQLiteDatabase, payment: Payment): Promise<void>;
// Invariant: Uses INSERT INTO ... ON CONFLICT(id) DO UPDATE or atomic transaction to safely handle allocation updates

export async function allocateLocalPayment(
  db: SQLiteDatabase,
  paymentId: string,
  allocations: Array<{ subCustomerId: string; amountMinor: number }>
): Promise<void>;

export async function convertCustomerHierarchy(
  db: SQLiteDatabase,
  params: { customerId: string; newParentCustomerId: string | null }
): Promise<void>;

// Cashbook & Expense Queries
export async function insertCashTransaction(db: SQLiteDatabase, tx: CashTransaction): Promise<void>;
export async function getCashTransactions(db: SQLiteDatabase, businessId: string): Promise<CashTransaction[]>;
export async function insertExpense(db: SQLiteDatabase, exp: Expense): Promise<void>;
export async function getExpenses(db: SQLiteDatabase, businessId: string): Promise<Expense[]>;
```

### 3. Contact Selection & Customer Creation Contract
```ts
// apps/mobile/src/services/contacts.ts
export interface DeviceContact {
  id: string;
  name: string;
  phoneNumber?: string;
}
export async function requestContactsPermission(): Promise<boolean>;
export async function pickDeviceContact(): Promise<DeviceContact | null>;
export function normalizeIndianPhoneNumber(rawPhone: string): string;
```

### 4. Supplier Engine & Ledger Contracts
```ts
// packages/contracts/src/supplier.ts
export const SupplierSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string().min(1).max(200),
  phone: z.string().min(7).max(20),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
  gstin: z.string().max(15).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  openingBalanceMinor: z.number().int().default(0),
  openingBalanceType: z.enum(['YOU_GAVE', 'YOU_GOT']).default('YOU_GOT'),
  isArchived: z.boolean().default(false),
});

// packages/core/src/ledger.ts
export function calculateSupplierBalance(entries: SupplierLedgerEntry[]): SupplierBalance;
// Invariant:
// In supplier khata, 'YOU GOT' (goods/services received on credit) increases payable amount.
// 'YOU GAVE' (payment made to supplier) decreases payable amount.
// Closing Due = Opening Due + sum(YOU GOT) - sum(YOU GAVE)
```

### 5. Role Conversion & Structured Address Contracts
```ts
// packages/contracts/src/customer.ts
export interface StructuredAddress {
  flatBuilding: string;
  areaLocality: string;
  pincode: string;
  city: string;
  state: string;
  shippingSameAsBilling: boolean;
  shippingAddress?: string;
}

// apps/mobile/src/db/local-queries.ts
export async function convertCustomerToSupplier(db: SQLiteDatabase, customerId: string): Promise<string>;
export async function convertSupplierToCustomer(db: SQLiteDatabase, supplierId: string): Promise<string>;
```

### 6. Calculator & SMS Reminder Contracts
```ts
// packages/core/src/calculator.ts
export function evaluateCalculatorExpression(expr: string): number;

// packages/core/src/reminders.ts
export function buildEntrySmsMessage(params: {
  partyName: string;
  amountMinor: number;
  entryType: 'YOU_GAVE' | 'YOU_GOT';
  entryDate: string;
  totalBalanceMinor: number;
  businessName: string;
  language?: string;
}): string;
```

---

## Code Layout
- `packages/core/src/` — Pure calculation rules: `hierarchy.ts`, `ledger.ts`, `allocation.ts`, `currency.ts`, `reminders.ts`, `calculator.ts`.
- `packages/contracts/src/` — Zod request/response contracts: `customer.ts`, `supplier.ts`, `ledger.ts`, `payment.ts`, `sync.ts`.
- `packages/config/src/tokens.ts` — Design tokens (Segoe UI fonts, colors, spacing).
- `apps/mobile/src/app/` — Expo router screens:
  - `_layout.tsx` — Root layout with SafeAreaProvider, StatusBar, Font loading.
  - `(tabs)/_layout.tsx` — Bottom navigation with safe area insets.
  - `(tabs)/customers/` — Parties view (Customers / Suppliers tabs), Customer create, Customer details, Customer profile, Address form, Entry details, Transactions with calculator.
  - `(tabs)/suppliers/` — Supplier list, Supplier create, Supplier ledger (`Inside_Supplier`), Supplier report options.
  - `(tabs)/settings/` — Customer SMS Settings, Global SMS Settings, SIM slot selector modal.
  - `(tabs)/cashbook/` — Offline Cashbook (In/Out, balance).
  - `(tabs)/more/expenses.tsx` — Offline Expense management.
  - `(tabs)/more/reports.tsx` — Offline Reports view.
- `apps/mobile/src/components/` — Reusable UI: `Input.tsx`, `Button.tsx`, `SyncBadge.tsx`, `CustomerCard.tsx`, `SupplierCard.tsx`, `CalculatorKeypad.tsx`, `ReportOptionsModal.tsx`, `SimSelectorModal.tsx`.
- `apps/mobile/src/db/` — Local database: `sqlite.ts`, `local-queries.ts`.
- `apps/mobile/src/services/` — `pdf-statement.ts`, `sms.ts`, `contacts.ts`.
- `apps/mobile/assets/fonts/` — Segoe UI font assets.
