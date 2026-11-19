# TallyLake E2E Test Infrastructure & Specification

## 1. Test Philosophy & Principles

### 1.1 Opaque-Box & Requirement-Driven Architecture
The TallyLake End-to-End (E2E) testing framework tests the application strictly from the perspective of an **end user and business operator** (Kirana store owner, wholesale distributor, retail merchant, contractor). 
- **Opaque-Box Testing**: Tests interact solely through public domain engines (`@tally-lake/core`), runtime validation contracts (`@tally-lake/contracts`), design system tokens (`@tally-lake/config`), local database models (`apps/mobile/src/db`), and public services. No tests mock out or bypass internal business rules.
- **Requirement-Driven**: Every test case directly links to a verifiable requirement in `PROJECT.md`, `ORIGINAL_REQUEST.md`, `docs/customer-subcustomer-architecture.md`, and `docs/tally-lake-mvp-functional-specification.md`.
- **Offline-First & Deterministic**: The entire test suite operates deterministically without external cloud network dependencies, ensuring 100% offline testability.

### 1.2 Mathematical Invariants & Precision
- **Integer Minor Units (Paise)**: All currency calculations are executed in integer paise (`1 INR = 100 paise`), preventing binary floating-point rounding errors.
- **Strict Ledger Invariants**:
  - `Net Customer Balance = Opening Balance + Sum(YOU_GAVE) - Sum(YOU_GOT)`.
  - Reversals never overwrite posted entries; they generate compensating audit records or mark status as `REVERSED`.
- **Hierarchy Invariants**:
  - Exactly two levels: `Parent` (top-level customer, `parentCustomerId = null`) and direct `Sub-Customer` (`parentCustomerId = parent.id`).
  - `Gross Consolidated Outstanding = Parent Own Balance + Sum(Direct Sub-Customer Balances)`.
  - `Net Consolidated Due = Gross Consolidated Outstanding - Unallocated Parent Payment Credits`.
  - Customer conversions (independent to sub-customer, re-parenting, or independence) strictly preserve 100% of past ledger transactions and timestamps.

### 1.3 Progressive Testability & Self-Containment
Each test is self-contained and isolated, generating its own unique UUIDs, test data fixtures, and assertions. Tests do not share state or depend on execution order.

---

## 2. Feature Inventory Coverage Mapping (26 Features)

The matrix below maps all 26 features defined in `PROJECT.md` to their corresponding test suites, verification tiers, contracts, and test files:

| Feature ID | Feature Name | Target Milestone | Primary Contract / Module | Test Suite File | Verification Technique | Tiers Covered |
|:---|:---|:---:|:---|:---|:---|:---:|
| **F01** | Strict Two-Level Customer Hierarchy | M1 | `hierarchy.ts` / `CustomerSchema` | `customer-hierarchy.test.ts` | Domain rule & schema validation | T1, T2, T3 |
| **F02** | Prevention of Multi-Level Nesting & Cross-Tenant | M1 | `hierarchy.ts` / `validateHierarchyAssignment` | `customer-hierarchy.test.ts` | Rejection invariant assertions | T1, T2, T3 |
| **F03** | Sub-Customer Creation Logic | M1 | `customer.ts` / `CreateCustomerSchema` | `customer-hierarchy.test.ts` | Contract validation & factory | T1, T2, T4 |
| **F04** | Independent Ledger Separation | M1, M2 | `ledger.ts` / `local-queries.ts` | `ledger-isolation-balances.test.ts` | Ledger transaction isolation | T1, T3, T4 |
| **F05** | Consolidated Financial Summary | M1 | `hierarchy.ts` / `calculateParentConsolidatedSummary` | `ledger-isolation-balances.test.ts` | Mathematical summary invariant | T1, T2, T3, T4 |
| **F06** | Opening Balance Sign Correction | M1 | `ledger.ts` / `calculateCustomerBalance` | `ledger-isolation-balances.test.ts` | Debit vs credit sign math | T1, T2, T3 |
| **F07** | Unallocated Parent Payment Recording | M1, M2 | `payment.ts` / `PaymentSchema` | `payment-allocation.test.ts` | Credit accumulation logic | T1, T2, T3, T4 |
| **F08** | Manual Payment Allocation | M1, M2 | `allocation.ts` / `validateManualAllocations` | `payment-allocation.test.ts` | Allocation sum & due bounds | T1, T2, T3, T4 |
| **F09** | Automatic Oldest-First Allocation | M1 | `allocation.ts` / `allocatePaymentOldestFirst` | `payment-allocation.test.ts` | Debt priority distribution | T1, T2, T3, T4 |
| **F10** | Real-Date Allocation Ordering | M2 | `allocation.ts` / `OutstandingBillItem` | `payment-allocation.test.ts` | Chronological date sorting | T1, T2, T3 |
| **F11** | Atomic Payment Allocation SQLite Persistence | M2 | `sqlite.ts` / `PaymentAllocationSchema` | `payment-allocation.test.ts` | Relational integrity & sum invariant | T1, T2, T3 |
| **F12** | Customer Conversion (Independent to Sub-Customer) | M2, M5 | `customer.ts` / `ConvertCustomerHierarchySchema` | `customer-conversion.test.ts` | Hierarchy mutation & validation | T1, T2, T3, T4 |
| **F13** | Re-Parenting & Independence Conversion | M2, M5 | `hierarchy.ts` / `validateHierarchyAssignment` | `customer-conversion.test.ts` | Hierarchy re-linking logic | T1, T2, T3, T4 |
| **F14** | Ledger History Invariant Preservation | M1, M2 | `ledger.ts` / `calculateRunningBalances` | `customer-conversion.test.ts` | Transaction history preservation | T1, T2, T3, T4 |
| **F15** | Offline Khata Ledger Workflows | M2, M5 | `ledger.ts` / `calculateCustomerBalance` | `ledger-isolation-balances.test.ts` | Offline debit/credit ledger | T1, T2, T3, T4 |
| **F16** | Offline Cashbook Storage & Queries | M2, M5 | `sqlite.ts` / `local-queries.ts` | `offline-bookkeeping.test.ts` | Cash In/Out & running balance | T1, T2, T3, T4 |
| **F17** | Offline Expense Management | M2, M5 | `sqlite.ts` / `local-queries.ts` | `offline-bookkeeping.test.ts` | Categorized expense calculations | T1, T2, T3, T4 |
| **F18** | Offline Financial Reports Generation | M2, M5 | `sqlite.ts` / Report aggregators | `offline-bookkeeping.test.ts` | Summary aggregations & totals | T1, T2, T3, T4 |
| **F19** | Device Contact Picker Integration | M4 | `contacts.ts` contract | `contacts-and-validation.test.ts` | Contact model & picker contract | T1, T2, T4 |
| **F20** | Dual Customer Creation UX | M4 | `customer.ts` / Dual entry model | `contacts-and-validation.test.ts` | Manual vs contact field mapping | T1, T2, T4 |
| **F21** | Indian Phone Normalization & Validation | M4 | `contacts.ts` / Phone parser | `contacts-and-validation.test.ts` | Regex & format normalizer (+91) | T1, T2, T4 |
| **F22** | Dynamic Android Safe Area Insets | M3 | `_layout.tsx` / `SafeAreaProvider` | `ui-design-safe-area.test.ts` | Safe area insets & padding specs | T1, T2 |
| **F23** | Segoe UI Typography & Standard Mobile Scale | M3 | `tokens.ts` / Typography tokens | `ui-design-safe-area.test.ts` | Font scale & minimum readability | T1, T2 |
| **F24** | Strict Red/Green Semantic Color Isolation | M3 | `tokens.ts` / Colors tokens | `ui-design-safe-area.test.ts` | Color isolation & palette checks | T1, T2 |
| **F25** | Form Input Validation & Inline Feedback | M3, M4 | `customer.ts`, `ledger.ts`, `payment.ts` | `contacts-and-validation.test.ts` | Zod schema constraints & errors | T1, T2, T4 |
| **F26** | Automated Unit & Integration Testing | M1, M2, M6 | Root test runner & test harness | `run-all.mjs` / Full Test Suite | Multi-tier test suite execution | T1, T2, T3, T4 |

---

## 3. 4-Tier Test Architecture

### Tier 1: Feature Coverage (Core Functional Assertions)
- Objective: Verify that each of the 26 features behaves correctly under standard conditions (happy path).
- Minimum Coverage: At least 5 distinct test cases per core feature.
- Test Scenarios:
  * Proper creation of independent customers and sub-customers linked to an eligible parent.
  * Validation that sub-customer transactions post only to the sub-customer ledger.
  * Calculation of gross consolidated outstanding and net consolidated due.
  * Recording of unallocated parent payments and verification that sub-customer ledgers are unaffected.
  * Execution of manual payment allocations and automatic oldest-first allocations.
  * Customer conversion to sub-customer, re-parenting, and restoration to independent status.
  * Running balance calculations for ledger entries, cashbook entries, and expense records.
  * Validation of Indian mobile phone numbers and standard form validation contracts.
  * Verification of design tokens (Segoe UI typography hierarchy, red/green semantic color isolation, and safe area configurations).

### Tier 2: Boundary & Corner Cases
- Objective: Stress-test every feature against edge conditions, invalid inputs, resource boundaries, and extreme data values.
- Minimum Coverage: At least 5 distinct boundary test cases per feature area.
- Test Scenarios:
  * Zero-value transactions (₹0 opening balance, ₹0 payment attempt, ₹0 invoice items).
  * 1-paisa boundary conditions (allocating ₹0.01, partial allocations leaving 1 paisa balance).
  * Very large financial values (₹1,00,00,000 / 10^9 paise; safe integer verification up to `Number.MAX_SAFE_INTEGER`).
  * Empty strings, whitespace-only strings, and maximum-length boundary strings (name = 200 chars, description = 500 chars, notes = 1000 chars).
  * Special characters and multi-lingual UTF-8 text (Telugu, Hindi, emoji, punctuation, single quotes, double quotes).
  * Invalid phone formats (too few digits, 9 digits, 11 digits, invalid prefixes, alphabetic characters).
  * Allocation over-spending: Attempting to allocate ₹1 paisa more than the payment amount or more than customer outstanding debt.
  * Hierarchy loop attacks: Attempting self-parenting (`A -> A`), 3-level nesting (`A -> B -> C`), and circular parentage.
  * Dates in distant past (year 2000), future dates, leap year dates (Feb 29), and ISO-8601 formatting.

### Tier 3: Cross-Feature Combinations & Pairwise Interactions
- Objective: Verify correctness when multiple distinct features interact simultaneously.
- Focus: State transitions, data synchronization across features, and race conditions.
- Test Scenarios:
  1. **Conversion + Parent Payment**:
     - Customer with existing debt is converted to a sub-customer of a parent that already has unallocated payment credits.
     - Verify: Unallocated parent credits are NOT automatically applied to the new sub-customer without explicit allocation action.
     - Verify: Parent's gross consolidated outstanding immediately includes the newly converted sub-customer's balance.
  2. **Parent Payment Allocation + Sub-Customer Reversal**:
     - Parent allocates ₹3,000 to Sub-Customer A.
     - Sub-Customer A subsequently reverses an earlier debit entry.
     - Verify: Sub-Customer ledger balance adjusts correctly to an advance balance without corrupting the parent's payment allocation history.
  3. **Oldest-First Auto-Allocation + Re-Parenting**:
     - Parent allocates payments across multiple sub-customers based on oldest due dates.
     - One sub-customer is subsequently re-parented to a different parent or made independent.
     - Verify: Historical payment allocation records and ledger entries remain intact and unaffected on the re-parented customer.
  4. **Khata Ledger + Cashbook Dual-Entry**:
     - A business receives cash from a customer (recorded in customer khata as `YOU_GOT` and in business cashbook as `CASH_IN`).
     - Verify: Customer outstanding decreases and business cash balance increases by the exact matching paise amount.
  5. **Parent in Credit (Advance) + Sub-Customers in Debit (Receivable)**:
     - Parent's own ledger has an advance balance (negative balance), while sub-customers owe money (positive balance).
     - Verify: Consolidated summary correctly adds signed balances to calculate accurate gross outstanding and net consolidated due.

### Tier 4: Real-World Application Scenarios (Pilot User Workflows)
- Objective: Exercise end-to-end operational workflows representing real business personas in the pilot market.
- Scenarios (>=5 comprehensive operational workflows):
  1. **Kirana Wholesale Distributor with 3 Branch Outlets**:
     - Distributor "Sri Krishna Wholesale" manages 3 retail branches under "Balaji Retail Group".
     - Multiple credit deliveries (`YOU_GAVE`) across branches on different dates.
     - Parent pays a lump-sum via RTGS; automatic oldest-first allocation distributes payment across branches.
     - Verified: Consolidated balance, branch ledgers, and residual balances.
  2. **Hardware Supplier & Subcontractor Conversion**:
     - "Vinayaka Electricals" begins as an independent customer purchasing wiring supplies on credit.
     - Later, "Mega Infra Projects" acquires the site and brings Vinayaka under its parent account.
     - Independent customer is converted to sub-customer.
     - Verified: Pre-conversion ledger history, post-conversion consolidated dues, and subsequent parent payment allocations.
  3. **High-Frequency Offline Dairy & Milk Vendor**:
     - Daily morning and evening milk deliveries on credit.
     - High-frequency cash in and cash out transactions recorded offline.
     - Business expense logging (fodder, transport, fuel).
     - End-of-week offline financial report generation showing customer balances, total cash in hand, and net operating expenses.
  4. **Electronics Retailer with Contact Import & Payment Reminders**:
     - Retailer creates customer by picking from contacts, with automatic phone normalization (`+91 98765 43210`).
     - Records purchase of appliance on credit (`YOU_GAVE`).
     - Generates localized WhatsApp and SMS reminder links with UPI deep link embedding.
  5. **Cloth Merchant with Disputed Transactions & Partial Manual Allocations**:
     - Fabric wholesaler delivers goods; customer disputes one shipment due to fabric defects.
     - Wholesaler posts formal reversal entry with reason description.
     - Customer parent pays partial amount; business owner manually allocates specific amounts to non-disputed invoices.
     - Verified: Exact running balances, partial allocation tracking, and unallocated credit persistence.

---

## 4. Test Suite Execution & Verification

### 4.1 Prerequisites
- Node.js v20+ (running on Node.js v24.15.0)
- Workspace packages installed (`pnpm install`)

### 4.2 Executable Test Suite Files
All tests are authored in `tests/e2e/`:
- `tests/e2e/ui-design-safe-area.test.ts`
- `tests/e2e/contacts-and-validation.test.ts`
- `tests/e2e/customer-hierarchy.test.ts`
- `tests/e2e/ledger-isolation-balances.test.ts`
- `tests/e2e/payment-allocation.test.ts`
- `tests/e2e/customer-conversion.test.ts`
- `tests/e2e/offline-bookkeeping.test.ts`
- `tests/e2e/tier2-boundary-corner.test.ts`
- `tests/e2e/tier3-cross-feature.test.ts`
- `tests/e2e/tier4-real-world-scenarios.test.ts`

### 4.3 Test Execution Command
To run the complete E2E test suite:
```bash
node tests/run-all.mjs
```
Individual test suites can also be executed directly using the test bundle runner.
