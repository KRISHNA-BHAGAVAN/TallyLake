# Khatabook --- Feature Inventory and Functional Logic

## Product-research reference for building a Khatabook-inspired application

**Research date:** 4 November 2026\
**Target market:** India\
**Purpose:** Inventory the publicly documented Khatabook capabilities
and explain the underlying application logic in developer-friendly
terms.

> **Important scope distinction**
>
> This document separates three kinds of information:
>
> - **Publicly documented features:** Mentioned in Khatabook's official website, Help Center, or Google Play listing.
> - **Implementation logic:** A practical explanation of how a similar feature could work in your application.
> - **Verify in app:** Capabilities whose exact behavior, availability, pricing, or eligibility may vary by app version, account, region, or rollout.
>
> "Cover every feature" cannot be guaranteed from public material alone:
> some functionality is account-gated or only visible inside the live
> app. Use the verification checklist near the end to complete a
> hands-on audit of the exact Khatabook build your client uses.

---

# 1. Product overview

Khatabook is an Indian digital _bahi khata_ / business ledger product.
Its core purpose is to help merchants record customer credit and
payments, see outstanding balances, remind customers to pay, and share
transaction reports.

Its current public product materials also advertise business tools such
as invoicing, inventory, payment collection, multiple businesses, staff
access, multi-device access/sync, and business loans. Exact feature
access should be verified in the app.

Primary sources reviewed:

- [Khatabook official website](https://khatabook.com/en/)
- [Khatabook Help Center](https://khatabook.com/help/en/)
- [Khatabook Google Play listing](https://play.google.com/store/apps/details?id=com.vaibhavkalpe.android.khatabook)
- [Khatabook feature overview article](https://khatabook.com/blog/khatabook-app-features/)

The official Google Play listing reviewed for this document was updated
on **28 October 2026**. It advertises credit/debit tracking,
SMS/WhatsApp reminders, GST and non-GST bills, inventory and low-stock
alerts, reports/dashboard, QR and payment options, multiple languages,
and business loans. The Help Center separately documents customer
management, reports, backup, profile/security, call reminders, SMS
reminders, bulk reminders, Khatabook Gold, and Loan Khata.

---

# 2. Core domain concepts

| Concept               | Meaning                                       | Developer interpretation                |
| --------------------- | --------------------------------------------- | --------------------------------------- |
| Business / Khata book | One business's records                        | Tenant or business workspace            |
| Owner                 | Person who owns the business account          | User with owner permissions             |
| Staff                 | Employee who can access business records      | Business member with role/permissions   |
| Customer              | Person/business who owes the merchant         | Party record with receivable ledger     |
| Supplier              | Person/business the merchant owes             | Party record with payable ledger        |
| Ledger / Khata        | Chronological money record for one party      | Ordered financial entries               |
| You Gave              | Merchant gave goods/money on credit           | Increases customer receivable           |
| You Got               | Merchant received money                       | Reduces customer receivable             |
| Due / outstanding     | Amount still owed                             | Net balance calculated from entries     |
| Reminder              | Request for a customer to pay                 | Outbound communication event            |
| Statement / report    | Summary of transactions and balances          | Date-filtered ledger projection/export  |
| Invoice / bill        | Document describing a sale and amount payable | Commercial document with line items/tax |
| Inventory             | Products and quantities held for sale         | Stock ledger and item catalogue         |

**Accounting terminology warning:** "You Gave" and "You Got" are
user-friendly labels. Internally define a consistent sign convention. Do
not scatter debit/credit sign calculations across frontend components.

---

# 3. Feature inventory and behavior

## 3.1 Account onboarding and authentication

**Public evidence:** Khatabook's Help Center has profile, mobile-number,
language, app-lock, and data-lock guidance.

**User-facing behavior to verify:** - Register/sign in using a mobile
number and OTP. - Recover access using the registered mobile number. -
Manage profile details. - Change the registered mobile number, subject
to verification. - Secure app access using an app lock (PIN,
fingerprint, or pattern, depending on device/version).

**Suggested logic:** 1. User enters mobile number. 2. Server generates
and sends an OTP through the configured provider. 3. Verify OTP with
expiry and attempt/rate limits. 4. Create or retrieve the user account. 5. Issue a secure session. 6. Require re-verification for sensitive
account changes. 7. App lock is an additional local access gate; it
should not replace server authentication.

**Security requirements:** OTP rate limiting, device/session management,
secure token storage, account recovery, and audit logging for
mobile-number changes.

## 3.2 Business profile and multiple business books

**Public evidence:** Khatabook advertises management of multiple
businesses in one app. Its website describes one app for multiple
businesses and access across desktop and mobile.

**Behavior:** - Create a business/book with a business name and
profile. - Switch between business books. - Keep customers and
transactions associated with the selected business. - Configure
business-specific details and preferences.

**Logic:** - `Business` is the tenant boundary. - Every customer,
supplier, ledger entry, invoice, inventory item, payment, setting, and
report must carry a `businessId` / `tenantId`. - Switching books changes
the active tenant context; it must not mix records. - Enforce tenant
authorization on the server for every request.

**Important:** Multiple business books are separate business workspaces.
They are not the same concept as a parent customer with sub-customers.

## 3.3 Customer management

**Public evidence:** The Help Center documents adding customers, sharing
transactions, editing/deleting customers, and reminders.

**Features:** - Add a customer by name. - Add optional phone/contact
information. - Select/import a contact if the app offers contact
access. - Search and open a customer. - Edit customer details. - Delete
or otherwise remove a customer, subject to app rules. - View that
customer's ledger and balance.

**Logic:** - Customer belongs to one business. - Use a stable customer
ID; do not identify customers by name or phone alone. - Search by
name/phone. - If a customer has financial history, avoid hard deletion.
Prefer archive/soft-delete or a controlled deletion flow that preserves
financial records. - Customer list balance should be calculated from
ledger entries or a reliable balance projection.

## 3.4 Customer ledger / khata

**Purpose:** A customer-specific history of money given and received.

**Typical screen content:** - Customer name and contact details. -
Current balance / amount due. - Transaction history. - Date, amount,
direction, and note for each entry. - Attached bill/photo where
supported. - Actions to add a transaction, share a transaction, request
payment, or send a reminder.

**Logic:** 1. Open a customer. 2. Load the customer's ledger entries in
date order. 3. Calculate opening balance and running balance. 4. Show
the current amount due. 5. Refresh the customer list/dashboard after a
transaction is posted.

**Example — how the running balance is calculated:**

| Ledger entry | Change in amount owed | Running balance |
| ------------ | --------------------: | --------------: |
| Opening due  |               +₹1,000 |          ₹1,000 |
| You Gave     |                 +₹500 |          ₹1,500 |
| You Got      |                 −₹700 |            ₹800 |

**How to read this:**

- The customer already owed ₹1,000 when the ledger was created.
- The business then gave the customer another ₹500 on credit, increasing the amount owed to ₹1,500.
- The customer paid ₹700, reducing the amount owed to ₹800.

For a simple customer receivable:

`Closing due = opening due + credit given - payments received`

If the result is negative, decide whether the product supports customer
advances and label them as an advance/credit balance rather than a
negative amount due.

## 3.5 Add "You Gave" transaction

**Meaning:** The merchant gave goods or money on credit. The customer
now owes more.

**Typical input:** - Amount (required). - Date/time. - Note /
description (optional). - Bill/photo attachment (if available). -
Due/repayment date (if supported).

**Logic:** - Validate a positive amount. - Create a ledger entry with
direction `GAVE` (or an equivalent domain type). - Increase the
customer's receivable. - Update running balance and summary metrics. -
Save creator and timestamps.

## 3.6 Add "You Got" transaction

**Meaning:** The merchant received money from the customer. The
customer's outstanding due decreases.

**Typical input:** - Amount. - Date/time. - Note. - Payment
mode/reference where supported. - Optional proof/attachment.

**Logic:** - Validate positive amount. - Create a receipt entry. -
Reduce the customer's outstanding balance. - If the receipt is greater
than the due, apply the configured advance/overpayment policy. - Do not
treat a payment request or reminder as a receipt. Only a confirmed
payment or explicit manual receipt entry should reduce the balance.

## 3.7 Opening balance

**Purpose:** Start using the app when the customer already owes money
(or has an advance) from earlier dealings.

**Recommended logic:** - Ask for the amount and whether it is due to the
business or an advance held for the customer. - Record the effective
date. - Store it as an opening-balance entry, distinct from an ordinary
sale or receipt. - Include it in running balance and reports. - Prevent
accidental duplicate opening balances; corrections should be auditable.

**Verify in app:** Exact opening-balance UX and whether it is exposed as
a separate action in the current release.

## 3.8 Edit, delete, and share transactions

**Public evidence:** The Help Center explicitly includes sharing a
transaction and editing/deleting a transaction.

**Behavior:** - Share an individual transaction with the customer. -
Edit or delete an entry according to the app's rules. - Update the
balance and reports after an allowed change.

**Recommended implementation:** - Restrict edits/deletes to authorized
roles. - Keep an audit record of actor, timestamp, before/after values,
and reason. - Recalculate affected balances. - For a robust bookkeeping
system, consider reversal/correction entries instead of silently erasing
posted financial history. - If the transaction is linked to an invoice,
payment, or allocation, handle dependent records atomically.

## 3.9 Repayment date / due-date tracking

**Public evidence:** The Help Center includes an article about setting a
repayment date.

**Behavior:** - Set a date by which a customer is expected to repay. -
Offer quick choices such as a future week/month or a specific calendar
date, if confirmed in the app. - Show the due date in the
customer/transaction context. - Use the date to support follow-up
reminders.

**Logic:** - Store `dueAt` separately from `occurredAt`. - A transaction
date describes when the credit happened; a due date describes when
repayment is expected. - Calculate overdue status using business
timezone and current date. - A due date does not itself change the
ledger balance.

## 3.10 Payment reminders --- WhatsApp and SMS

**Public evidence:** Current Play listing advertises SMS/WhatsApp
payment reminders. The Help Center documents WhatsApp/SMS reminders,
automatic SMS, changing SMS language, and repayment dates.

**Behavior:** - Send a reminder to an individual customer. - Use the
customer's current outstanding amount and relevant repayment date. -
Choose supported communication channel. - Set reminder language where
supported. - Send a payment link if that specific reminder flow supports
one. - Optionally enable automatic SMS reminders.

**Logic:** 1. Load the latest due balance. 2. Prepare a message with
business/customer details, amount, and payment instructions/link if
supported. 3. Confirm the recipient and channel. 4. Send through an
approved messaging provider or open the WhatsApp/SMS share intent. 5.
Record a reminder event and provider status if available. 6. Sending a
reminder must never alter the customer's ledger.

**Important:** Do not assume that opening WhatsApp means the message was
delivered. Track `drafted`, `handed_off`, `sent`, `delivered`, or
`failed` only where the channel/provider supports reliable evidence.

## 3.11 Automatic SMS reminders

**Public evidence:** A dedicated Help Center category covers enabling
automatic SMS to customers and SMS language.

**Suggested behavior:** - Business owner enables/disables automatic
SMS. - Configure eligibility and timing. - App identifies customers with
eligible outstanding balances. - Send reminder messages according to the
configured schedule and consent/plan limits.

**Logic safeguards:** - Avoid duplicate reminders for the same
event/window. - Respect opt-outs, quiet hours, provider limits, and
legal requirements. - Use the latest balance at send time. - Log message
status and cost/credit consumption where applicable. - Do not send
reminders for settled accounts.

**Verify:** Exact trigger schedule, number of reminders, and plan
entitlements in the live app.

## 3.12 Call reminders and secret calls

**Public evidence:** The Help Center has a dedicated Call Reminders
section covering Reminder Calls, Secret Calls, bulk calls,
missed/incomplete calls, how customers pay, answered-call status,
recharge plans, and blocked numbers.

**Behavior:** A merchant can use an automated call-based reminder
service to nudge customers about outstanding payments. The exact caller
ID, voice content, and service behavior must be checked in the app.

**Logic:** - Merchant selects customer(s) and reminder amount/context. -
Validate eligible phone number and available call plan/credits. - Submit
a call job to the telephony provider. - Track provider result: queued,
initiated, answered, missed, failed, or unknown. - Allow retries only
under configured limits. - Keep call outcome separate from payment
status: an answered call does not mean the customer paid.

**Privacy and compliance:** Confirm consent, caller-ID rules, opt-out
handling, provider requirements, and applicable telecom regulations.

## 3.13 Bulk reminders

**Public evidence:** The Help Center documents bulk reminders, sending
reminders to multiple customers, coin usage, sample message, and
language selection.

**Behavior:** - Select multiple customers with outstanding dues. -
Preview the message. - Choose language/channel where supported. - See
how many credits/coins the operation will consume. - Confirm and send.

**Logic:** 1. Filter eligible customers. 2. Generate a per-customer
message using that customer's latest due. 3. Display recipients and
cost/credit count. 4. On confirmation, enqueue one reminder job per
recipient. 5. Track each result independently. 6. Provide summary
counts: sent, failed, skipped, and pending.

Never send a single customer's balance to another customer. Bulk sending
must be recipient-isolated.

## 3.14 Customer and business reports (PDF)

**Public evidence:** The official Help Center documents: - Download
summary of all customers/transactions. - View report of all
transactions. - Download a summary of one customer.

The official website advertises downloadable/shareable reports
containing transaction details.

**Report types:** - One customer's statement. - All-customer/business
transaction report. - Date-filtered transaction report. - Summary of
balances and debit/credit activity.

**Suggested statement contents:** - Business and customer identity. -
Report period and generation timestamp. - Opening balance. - Transaction
rows. - Total You Gave. - Total You Got. - Closing balance / amount due.

**Logic:** - Use the same ledger calculation as the customer screen. -
Support date filters. - Clearly define whether opening balance is as of
the start of the period. - Generate PDF on server or client using a
consistent template. - Ensure report totals reconcile with the
underlying entries. - Apply tenant/role permissions before export.

## 3.15 Payment collection --- QR, UPI, payment links, cards/wallets

**Public evidence:** Current Google Play listing advertises Khatabook QR
and payment options including UPI, cards, and wallets. The official
website advertises QR-enabled UPI collection and payment links. An older
official feature article describes requesting money through UPI.

**Potential user flows:** - Display merchant's QR code for in-store
payment. - Create a payment request/link for a specified amount. - Share
the payment request with a customer. - Receive provider confirmation and
reflect successful payment in records.

**Logic:** 1. Merchant selects a customer and amount (or creates a
general collection request). 2. Create a payment intent/request with a
payment provider. 3. Display QR/link. 4. Customer pays using supported
rail. 5. Verify provider callback/webhook or settlement record. 6. Only
after verified success, record the receipt and reconcile it to the
relevant customer. 7. Handle pending, failed, cancelled, refunded, and
reversed payments separately.

**Security/integrity:** - Never mark a payment successful merely because
the customer says they paid or a QR was displayed. - Verify server-side
provider events. - Make webhook processing idempotent. - Store provider
reference IDs. - Reconcile ledger receipts with provider settlement
reports. - Clearly show payment fees/settlement timing if applicable.

**Verify:** Provider, eligibility, charges, settlement behavior, and
exact supported methods for the current merchant account.

## 3.16 GST and non-GST billing / invoices

**Public evidence:** Current Google Play listing advertises creating and
sharing GST and non-GST bills quickly, including WhatsApp sharing.

**Potential invoice fields:** - Invoice number and date. -
Seller/business details. - Customer details. - Items/services, quantity,
rate. - Discount. - Taxable value. - GST rate and tax components, as
applicable. - Total payable. - Payment terms/status.

**Logic:** 1. Select customer. 2. Add line items and quantities. 3.
Calculate line totals, discounts, and taxes. 4. Validate tax
configuration and required business/customer fields. 5. Generate invoice
number according to business rules. 6. Save invoice and line items. 7.
Generate PDF/shareable bill. 8. Record payment status separately from
invoice creation. 9. If credit is extended, post the appropriate
receivable to the customer's ledger. 10. If paid immediately, record the
payment and reconcile it with the invoice.

**Important:** A bill/invoice and a ledger entry are related but not
interchangeable. Avoid double-posting the same sale into the customer
ledger.

**Compliance:** GST tax treatment, invoice numbering, credit notes,
e-invoicing/e-way bill applicability, and record retention require
India-specific accounting/legal validation. Do not implement tax rules
from assumptions.

## 3.17 Inventory and stock management

**Public evidence:** Current Google Play listing advertises real-time
stock tracking, low-stock alerts, and item-wise report export. Official
website markets inventory management.

**Typical capabilities to verify in the app:** - Create/edit products or
services. - Product name, unit, SKU/barcode, and price. - Opening
stock. - Purchase/stock-in. - Sale/stock-out. - Current stock
quantity. - Low-stock threshold and alert. - Item-wise stock
report/export.

**Logic:** - Maintain a product catalogue. - Record every stock movement
as an immutable or auditable event. -
`Current stock = opening stock + stock in - stock out +/- adjustments`. -
Trigger low-stock alert when current stock falls below configured
threshold. - A sale invoice with inventory items should create
corresponding stock-out movements. - A purchase should create stock-in
movements. - Returns and adjustments must reverse or correct stock
movements with traceability.

**Important:** A plain customer "You Gave" ledger entry should not
automatically reduce inventory unless it is explicitly linked to a
product sale.

## 3.18 Accounting dashboard / business overview

**Public evidence:** Current Google Play listing advertises an
all-in-one accounting dashboard for accounting, credit, invoices, and
reports. The official website describes a digital ledger and business
management platform.

**Potential dashboard information:** - Customer receivables / amount to
collect. - Supplier payables / amount to pay, if supported. - Recent
transactions. - Invoices and their statuses. - Collection activity. -
Inventory/low-stock summary, if inventory is enabled.

**Logic:** - Define every metric in business terms. - Display the date
range. - Use one source of truth for balances. - Do not call credit
given "cash received" or equate sales with collections. - Reconcile
dashboard numbers against detailed reports.

**Verify:** Exact dashboard cards and formulas in the target version.

## 3.19 Multiple devices, desktop access, and synchronization

**Public evidence:** Official website advertises use across desktop and
mobile, real-time data sync, and access for staff and business owners.
It also advertises access anywhere/anytime.

**Behavior:** - Sign in to the same business from supported devices. -
View current business data. - Sync changes between devices. - Support
staff and owner access where available.

**Logic:** - Server is the source of truth for shared business data. -
Every write has an ID and version/timestamp. - Use idempotency keys to
avoid duplicate transactions after retries. - Use optimistic
concurrency/version checks to prevent lost updates. - If offline edits
are supported, queue them locally and resolve conflicts explicitly. -
Never silently overwrite one financial entry with another device's edit.

**Verify:** Whether the current app is online-only, offline-capable, or
hybrid; what platforms and device limits apply.

## 3.20 Staff access and permissions

**Public evidence:** Official website describes access for staff and
business owners. Exact role granularity is not fully documented on the
public pages reviewed.

**Potential behavior:** - Owner invites/adds staff. - Staff accesses
selected business books. - Owner controls what staff can view or
change. - Owner can revoke access.

**Recommended role model:** - Owner: full control, settings, billing,
members. - Manager: operational access, with configurable
restrictions. - Staff: only assigned tasks/records. - Read-only: view
but cannot create or modify.

**Logic:** - Enforce permissions server-side. - Scope membership to a
business. - Audit financial actions by staff identity. - Revoke sessions
when access is removed. - Do not rely on hiding buttons in the frontend.

**Verify:** Actual roles, invitation process, and permission matrix in
the live app.

## 3.21 Automatic data backup and data transfer

**Public evidence:** Official website advertises automatic data backup.
The Help Center includes automatic backup, transferring data to another
phone, and manual backup.

**Behavior:** - Back up business data to the user's account/cloud. -
Restore or transfer data when changing devices. - Possibly allow manual
backup initiation.

**Logic:** - Define backup scope: parties, ledgers, attachments,
invoices, inventory, settings, and staff data. - Encrypt data in transit
and at rest. - Associate backup with the authenticated
account/business. - Store backup version and timestamp. - Validate
integrity before restore. - Avoid duplicate imports by using stable IDs
and restore IDs. - Provide clear backup/restore status and error
handling.

**Important:** Backup is not the same as sync. Backup is a recovery
snapshot; sync keeps multiple active devices consistent.

## 3.22 App Lock and Data Lock

**Public evidence:** Help Center documents "App Lock" and "Data Lock,"
including how to set App Lock.

**Behavior to verify:** - App Lock may require device authentication/PIN
before opening the app. - Data Lock may be a separate privacy/security
control; exact meaning must be checked in the current app.

**Implementation guidance:** - Use platform secure authentication APIs
where possible. - Avoid storing raw PINs. - Rate-limit PIN attempts and
use secure local storage. - Explain whether lock protects only local app
access or also server-side data. - Keep server authorization active
regardless of local lock.

## 3.23 Language and localization

**Public evidence:** Official website advertises 12 supported languages;
current Google Play listing says English, Hindi, and 10+ regional
languages. Help Center documents changing app language and reminder SMS
language.

**Behavior:** - Choose application language. - Display labels and
navigation in selected language. - Generate reminders in supported
language. - Format currency and dates for the locale.

**Logic:** - Store language preference per user or business, according
to product behavior. - Keep financial values language-neutral in
storage. - Use translation keys rather than hard-coded UI text. - Test
numerals, dates, currency, PDF fonts, and message templates in each
language.

## 3.24 Customer support and help

**Public evidence:** Official website advertises multilingual support;
Help Center offers chat/call support.

**Potential behavior:** - Browse help topics. - Contact support by chat
or phone. - Submit an issue or feedback. - View help for reminders,
reports, backup, account, and product features.

**Logic for a replica:** - Help content/FAQ module. - Support contact
entry points. - Optional ticket ID and status if building in-app
support. - Do not expose another user's business or financial data to
support staff without an authorized support workflow and audit trail.

## 3.25 Khatabook Gold

**Public evidence:** The official Help Center has a dedicated Khatabook
Gold FAQ category.

**Important limitation:** The public category confirms that a Gold
offering/help topic exists, but the exact current benefits, price,
eligibility, and entitlements were not established from the pages
reviewed.

**Implementation if client wants a comparable paid tier:** - Plan
catalogue. - Entitlements/features by plan. - Purchase/renewal status. -
Expiry and grace period. - Payment and refund handling. - Server-side
feature gating. - Clear plan terms and customer support.

Do not copy plan names, prices, or claimed benefits without verifying
current official details.

## 3.26 Loan Khata and business loans

**Public evidence:** Help Center has a Loan Khata FAQ. The current
Google Play listing advertises business-loan applications through
lending partners and describes digital applications, partner lenders,
and EDI (Easy Daily Instalment) repayment options.

**Two concepts to keep distinct:** - **Loan Khata:** A
bookkeeping/loan-related feature category in Khatabook. - **Business
loan offer/application:** A financial product facilitated through
lending partners, subject to eligibility, consent, and lender
underwriting.

**Possible loan application flow:** 1. Merchant views offer and
disclosures. 2. Merchant gives explicit consent to share required
information. 3. Eligibility/application information is collected. 4.
Application is sent to the relevant regulated lending partner. 5. Lender
performs underwriting and decides approval. 6. If approved, lender
disburses funds and provides loan terms. 7. Repayment schedule and
payments are tracked according to the lender's system.

**Important:** A replica does not automatically need to offer credit.
Lending is a regulated, high-risk product involving KYC, consent,
disclosures, partner contracts, and regulatory compliance. Treat it as
out of scope unless the client explicitly requires it and obtains
qualified legal/compliance advice.

## 3.27 Payment plans, SMS credits, call reminder recharge, and service limits

**Public evidence:** Help Center reminder sections refer to SMS plans,
reminder limits, coins used for bulk reminders, and call reminder plan
recharge.

**Behavior:** - User may need a plan/credits to send certain reminder
types. - App previews or explains the number of credits consumed. - User
can recharge or buy a plan. - The app tracks remaining credits/plan
validity.

**Logic if implementing metered messaging:** - Maintain a credit
wallet/entitlement ledger. - Reserve credits before enqueueing a bulk
job. - Deduct only according to documented provider/business policy. -
Refund credits for qualifying failures if the plan terms say so. -
Prevent duplicate deductions on retries. - Show purchase history and
remaining balance.

**Verify:** Current pricing, credit rules, plan validity, and feature
availability.

---

# 4. Core data model for a Khatabook-style product

The following is a recommended conceptual model, not a claim about
Khatabook's internal schema.

---

Entity Purpose

---

`users` Login identity

`businesses` Business/khata books

`business_members` Owner/staff membership and role

`business_settings` Business preferences

`parties` / `customers` Customer and supplier records

`ledger_entries` You Gave / You Got / opening
balance / adjustments

`payments` Payment receipts or provider
payment events

`payment_allocations` Distribution of one payment across
balances

`reminders` SMS/WhatsApp/call reminder requests
and status

`invoices` Invoice headers

`invoice_items` Invoice line items

`products` Item catalogue

`stock_movements` Stock-in/out/adjustment history

`attachments` Photos/documents

`reports` Optional generated report metadata

`backups` Backup metadata and restore
tracking

`audit_events` Sensitive action history

`subscriptions` / `entitlements` Paid plans and feature access

`payment_provider_events` Verified external payment events
-----------------------------------------------------------------------

## 4.1 Ledger entry example

```json
{
  "id": "LE-1001",
  "businessId": "B-001",
  "partyId": "C-001",
  "entryType": "YOU_GAVE",
  "amountMinor": 500000,
  "currency": "INR",
  "occurredAt": "2026-11-04T10:00:00+05:30",
  "description": "Goods supplied",
  "createdBy": "U-001",
  "status": "POSTED"
}
```

`amountMinor` represents paise (₹5,000 = 500,000 paise). Use integer
minor units or a safe decimal type for money; do not use JavaScript
floating-point arithmetic for financial amounts.

## 4.2 Balance formula

For a customer receivable:

`Outstanding = opening due + sum(You Gave) - sum(You Got applied)`

Use a shared domain/service function for balance calculation. The
customer page, dashboard, and reports must use the same calculation
rules.

---

# 5. Integration with the agreed parent/sub-customer architecture

The client-specific hierarchy is an extension requested by your client.
It should not be described as a native Khatabook feature.

Agreed requirements: 1. One-level hierarchy only: parent →
sub-customers. 2. A parent can have multiple sub-customers. 3. A
sub-customer cannot have children. 4. Parent and each sub-customer have
independent ledgers. 5. Parent can view consolidated balances. 6.
Existing independent customers can be converted into sub-customers. 7.
Conversion preserves all historical transactions and payment records. 8.
Parent-level payments are recorded unallocated by default. 9. The
business owner can optionally allocate an unallocated payment later. 10.
Automatic oldest-outstanding-first allocation is controlled by an
application setting and is OFF by default. 11. Unallocated credits must
be shown separately; they must not silently change an individual
sub-customer ledger. 12. Enforce the conversion and hierarchy validation
rules in `customer-subcustomer-architecture.md`.

The hierarchy changes how the customer list and consolidated reports are
organized. It must not duplicate or move underlying financial entries.

---

# 6. Suggested implementation priority

## Phase 1 --- Minimum viable ledger

- Authentication and business profile.
- Multiple business books if required.
- Customer/supplier records.
- Individual customer ledger.
- Opening balance.
- You Gave / You Got entries.
- Running balance.
- Transaction edit/delete/correction rules.
- Customer search.

## Phase 2 --- Client's differentiating hierarchy feature

- Parent/sub-customer creation.
- Independent child ledgers.
- Consolidated parent view.
- Existing customer conversion.
- Parent-level receipt recorded unallocated by default.
- Optional later manual allocation.
- Optional automatic oldest-first allocation setting (OFF by default).

## Phase 3 --- Collection and reporting

- Individual reminders.
- Bulk reminders.
- Repayment dates.
- Customer statement PDF.
- Business transaction report.
- Dashboard metrics.
- WhatsApp/SMS integrations.

## Phase 4 --- Sales and inventory

- GST/non-GST invoices.
- Product catalogue.
- Stock movement tracking.
- Low-stock alerts.
- Item-wise reports.
- Invoice-to-ledger/payment reconciliation.

## Phase 5 --- Business operations and advanced services

- Staff roles and permissions.
- Desktop/multi-device sync.
- Backup/restore.
- App lock/security settings.
- Localization.
- Paid reminder plans/entitlements if required.
- Payment collection integrations.
- Loans only if explicitly required and compliance is addressed.

---

# 7. Hands-on verification checklist

Use the current Khatabook app with a test business and record
screenshots or screen recordings. This is the step that turns this
research inventory into an implementation-ready clone specification.

## Account and business

- [ ] Sign-up/login and OTP flow.
- [ ] Business creation and editing.
- [ ] Multiple business books and switching.
- [ ] Staff invitation and permissions.
- [ ] App Lock and Data Lock behavior.
- [ ] Language settings.

## Customers and ledger

- [ ] Add customer and optional fields.
- [ ] Contact import/selection.
- [ ] Opening balance.
- [ ] You Gave transaction.
- [ ] You Got transaction.
- [ ] Add notes and attachments.
- [ ] Set repayment/due date.
- [ ] Share transaction.
- [ ] Edit/delete customer.
- [ ] Edit/delete transaction.
- [ ] Customer running balance and list totals.
- [ ] Advance/overpayment behavior.

## Reminders and collections

- [ ] WhatsApp reminder flow.
- [ ] SMS reminder flow.
- [ ] Automatic SMS setting and schedule.
- [ ] Reminder language.
- [ ] Bulk reminder selection, preview, and coin usage.
- [ ] Reminder Call and Secret Call flow.
- [ ] Missed/failed/answered call status.
- [ ] Payment request link.
- [ ] QR payment flow.
- [ ] Payment success, pending, failure, refund, and reconciliation
      behavior.

## Reports and backup

- [ ] One-customer PDF statement.
- [ ] All-customer summary.
- [ ] All-transaction report.
- [ ] Date filters.
- [ ] Report totals vs ledger totals.
- [ ] Automatic backup.
- [ ] Manual backup.
- [ ] Restore/transfer to another phone.

## Billing and inventory

- [ ] GST invoice creation.
- [ ] Non-GST bill creation.
- [ ] Invoice sharing.
- [ ] Tax calculation and rounding.
- [ ] Product creation/editing.
- [ ] Stock-in and stock-out.
- [ ] Low-stock alert.
- [ ] Item-wise report export.
- [ ] Invoice/stock/ledger linkage.

## Commercial and optional features

- [ ] Khatabook Gold details and entitlements.
- [ ] Loan Khata details.
- [ ] Business loan offer/application and consent.
- [ ] SMS/call plan pricing and credits.
- [ ] Supported payment methods and fees.
- [ ] Support channels.

For each test, record: 1. App version, platform, and date. 2. Navigation
path. 3. User role and business context. 4. Input fields and validation. 5. State changes after saving. 6. Effect on ledger, dashboard, reports,
and inventory. 7. Error, cancellation, reversal, and retry behavior. 8.
Whether the feature is free, paid, account-gated, or region-limited.

---

# 8. Research sources

The following primary sources were reviewed:

1.  [Khatabook Google Play
    listing](https://play.google.com/store/apps/details?id=com.vaibhavkalpe.android.khatabook)
    --- current advertised capabilities, including credit/debit
    tracking, reminders, GST/non-GST bills, inventory, dashboard,
    payment methods, languages, and business loans. Listing reviewed 4
    November 2026; its displayed update date was 28 October 2026.
2.  [Khatabook Help Center](https://khatabook.com/help/en/) ---
    categories for Managing Customers, My Profile, Reports, Data Backup,
    Khatabook Gold, Loan Khata, Call Reminders, SMS Reminders, and Bulk
    Reminders.
3.  [Managing Customers help
    category](https://khatabook.com/help/en-us/section/X1IX8hAAACQATxC0/)
    --- add customer, add/share/edit/delete transactions, edit/delete
    customer, WhatsApp/SMS reminders, automatic SMS, language, and
    repayment date.
4.  [My Profile help
    category](https://khatabook.com/help/en-us/section/X1IYdRAAAGYITxMQ/)
    --- app language, App Lock, Data Lock, mobile-number change, and
    data deletion consent.
5.  [Reports help
    category](https://khatabook.com/help/en-us/section/X1IYORAAACQATxH_/)
    --- all-customer/transaction summary, all-transaction report, and
    one-customer summary.
6.  [Data Backup help
    category](https://khatabook.com/help/en-us/section/X1IYWBAAACUATxKH/)
    --- automatic backup, phone transfer, and manual backup.
7.  [Call Reminders help
    category](https://khatabook.com/help/en-us/section/YQDjqhMAACUAXYfS/)
    --- Reminder Calls, Secret Calls, bulk calls, call outcomes, and
    plan recharge.
8.  [SMS Reminders help
    category](https://khatabook.com/help/en-us/section/YcBpPxUAACMAHCpz/)
    --- SMS reminders, bulk SMS, plans, limits, sender identity, and
    payment links.
9.  [Bulk Reminders help
    category](https://khatabook.com/help/en-us/section/Y-tNFxAAAB4AwKke/)
    --- bulk reminder recipients, coins, message preview, and language.
10. [Khatabook official website](https://khatabook.com/en/) --- multiple
    businesses, desktop/mobile use, staff access, real-time sync,
    reminders, UPI QR, reports, backup, and multilingual support.
11. [Khatabook feature overview
    article](https://khatabook.com/blog/khatabook-app-features/) ---
    older product walkthrough of customer creation, transactions,
    multiple books, PDF reports, payment requests, and reminders. Treat
    older details as historical until verified against the current app.

## Research limitations

Public pages do not expose the complete internal product specification
or every in-app screen. Some items are account-, region-, plan-, or
partner-dependent. Inventory, billing, staff, payment collection, and
loans are advertised, but the precise workflow and availability must be
confirmed in the target app. This document describes implementation
logic for a comparable product; it does not assert access to Khatabook's
proprietary source code or internal architecture.
