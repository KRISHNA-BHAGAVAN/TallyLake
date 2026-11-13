# Tally Lake — MVP Functional Specification

**Product:** Tally Lake  
**Document:** MVP scope, feature logic, architecture, and technology stack  
**Platform:** Android (APK distributed directly to a maximum of 3–4 trusted users)  
**Operating model:** Free, offline-first, no subscriptions, no paid plans, no coins  
**Languages:** Telugu and English  
**Status:** Proposed MVP specification

---

## 1. Product vision and constraints

Tally Lake is a private bookkeeping and small-business management application. It is intended for a maximum of 3–4 trusted users who install the Android APK directly.

The application must:

- Be free to build and free to use.
- Have no subscriptions, paid plans, coins, message credits, or in-app purchases.
- Work without an internet connection for normal bookkeeping operations.
- Store data locally on each device.
- Synchronize changes between approved devices whenever internet access is available.
- Provide cloud backup without making cloud connectivity a requirement for daily use.
- Support Telugu and English.
- Keep the implementation small and maintainable. Do not build infrastructure intended for thousands of users.

### 1.1 Explicitly excluded from this MVP

The following Khatabook sections are excluded:

- **3.11 — Automatic SMS reminders**
- **3.12 — Call reminders and secret calls**
- **3.25 — Khatabook Gold**
- **3.26 — Loan Khata and business loans**
- **3.27 — Paid plans, SMS credits, call-recharge systems, and service limits**

Additional exclusions and constraints:

- No subscription or payment gateway for using Tally Lake.
- No paid SMS gateway or automated customer-reminder service.
- **Authentication exception:** use the Meta WhatsApp Cloud API test number to deliver login/verification OTPs only. The intended free test allowance is up to 5 approved recipient users, with up to 1,000 messages per recipient user per day, subject to Meta's current test-number limits and policies.
- Do not use the WhatsApp API to send payment reminders, bulk customer messages, invoices, or other business communications.
- WhatsApp and SMS customer reminders are prepared locally and handed off to the user's installed messaging app for optional manual sending.
- No Data Lock feature. Only App Lock is included.
- No customer-support ticketing or paid support workflow. Section 3.24 is limited to an in-app FAQ.
- No iOS or web application in the MVP.
- No public user registration. Access is limited to invited and approved members.

---

## 2. MVP feature scope

The MVP includes only the following features from the reference feature inventory:

| Included section | Feature                                         |
| ---------------- | ----------------------------------------------- |
| 3.1              | Account onboarding and authentication           |
| 3.2              | Business profile and business books             |
| 3.3              | Customer management                             |
| 3.4              | Customer ledger / khata                         |
| 3.5              | You Gave transaction                            |
| 3.6              | You Got transaction                             |
| 3.7              | Opening balance                                 |
| 3.8              | Edit, delete, and share transactions            |
| 3.9              | Repayment date / due-date tracking              |
| 3.10             | Payment reminders — WhatsApp and SMS sharing    |
| 3.13             | Bulk reminders, without paid messaging services |
| 3.14             | Customer and business reports (PDF)             |
| 3.15             | Payment collection — QR and UPI                 |
| 3.16             | GST and non-GST billing / invoices              |
| 3.17             | Inventory and stock management                  |
| 3.18             | Accounting dashboard / business overview        |
| 3.19             | Multiple devices and synchronization            |
| 3.20             | Staff access and permissions                    |
| 3.21             | Automatic backup and data transfer              |
| 3.22             | App Lock only                                   |
| 3.23             | Telugu and English only                         |
| 3.24             | FAQ only                                        |

The parent/sub-customer architecture is a required Tally Lake feature. Its rules are documented in Section 4 and in [customer-subcustomer-architecture.md](customer-subcustomer-architecture.md) file.

---

## 3. Feature requirements and functional logic

### 3.1 Account onboarding and authentication

**Goal:** Restrict access to the business owner and up to 3–4 approved members.

#### Account activation

1. Do not provide public self-registration.
2. The first user initializes the application and becomes the business owner.
3. The owner can invite members using a one-time invitation code or QR code.
4. The invited member enters their phone number and requests an OTP.
5. The backend generates a cryptographically secure OTP, stores only its hash with a short expiry (five minutes), and sends it using the Meta WhatsApp Cloud API test number.
6. Configure the Meta WhatsApp Cloud API test number and explicitly permitted recipient phone numbers. Use this test-number integration for authentication OTPs in development and the intended small-scale deployment. The intended free allowance is up to 5 approved recipient users and up to 1,000 messages per recipient user per day, subject to Meta's current test-number limits and policies.
7. Verify the OTP on the backend. Enforce expiry, single-use verification, attempt limits, and resend cooldowns.
8. After successful verification, activate the invited member and register the device. Public self-registration remains disabled; only owner-approved members can be activated.
9. Store session credentials using `expo-secure-store`. Never store credentials in plain text.
10. The owner can revoke a member or device. A disconnected device receives the revocation when it next connects.

#### WhatsApp OTP requirements

- Use the Meta WhatsApp Cloud API test number only for authentication OTP delivery. This is an intentional exception to the no-automated-customer-messaging rule.
- Keep all WhatsApp Cloud API calls in the backend. Never call the API directly from the mobile application.
- Store the Meta access token and phone number ID as backend secrets/configuration. Never include them in the APK or source control.
- Restrict OTP delivery to the intended, owner-approved members and recipient numbers permitted by the Meta test-number setup. The test setup is intended to support up to 5 recipient users and up to 1,000 messages per recipient user per day; verify the active allowance in Meta before deployment.
- Generate OTPs using a cryptographically secure random generator.
- Store only a one-way hash of each OTP. Bind it to the phone number and authentication request.
- OTPs must expire after five minutes and become invalid immediately after successful verification.
- Enforce verification-attempt limits and resend cooldowns.
- Do not use the test number for payment reminders, bulk reminders, or any customer messaging feature.
- Keep OTP delivery behind an authentication messaging-provider interface so the delivery mechanism can be replaced without changing authentication or business logic.

#### Authentication security

- Limit invalid OTP attempts and resend frequency.
- Do not reveal whether a phone number belongs to an existing account.
- Never log OTP values, access tokens, session credentials, or API secrets.

#### Offline behavior

- A previously activated member can continue using the app offline.
- Initial activation requires an internet connection.
- Local App Lock protects access while offline.
- Remote member/device revocation takes effect when the device next synchronizes.

---

### 3.2 Business profile and business books

**Goal:** Store the identity and basic configuration of the business.

#### Business profile fields

- Business name
- Owner name
- Phone number
- Business address
- Email (optional)
- GSTIN (optional)
- Business logo (optional)
- Default language
- Currency (INR for the initial India-focused MVP)
- Financial year start date
- Invoice numbering prefix and next number

#### Logic

1. The owner creates the primary business profile during setup.
2. The business profile is synchronized to all approved devices.
3. Only authorized members can edit business settings.
4. Business settings are cached locally and remain available offline.
5. If multiple business books are required, the owner can create more than one business profile under the same installation, subject to the same member access rules.
6. Every customer, transaction, invoice, inventory item, and report must be scoped to the correct business.
7. Do not add subscription-based limits for the number of business books.

---

### 3.3 Customer management

**Goal:** Maintain customer records and make them easy to search and manage.

#### Customer fields

- Customer ID (UUID)
- Customer name
- Phone number
- Address
- Email (optional)
- Notes
- Parent customer ID (nullable)
- Created date
- Updated date
- Active/archived status

#### Logic

1. The user can add, view, edit, archive, and search customers.
2. Search should support customer name and phone number.
3. A customer can have an opening balance.
4. A customer can have an independent ledger.
5. The customer list should display the current outstanding balance.
6. Archived customers remain available in historical reports and transaction references.
7. Do not hard-delete a customer who has ledger activity. Use archive or a controlled deletion process only when no financial history exists.
8. Customer records created offline are assigned UUIDs locally and synchronized later.
9. Duplicate customer detection can warn about matching phone numbers or names, but must not automatically merge records.

Parent/sub-customer behavior is defined in Section 4.

---

### 3.4 Customer ledger / khata

**Goal:** Show a chronological record of all financial activity for a customer.

#### Ledger screen

Display:

- Customer name and contact details
- Current balance
- Opening balance
- Transaction date and time
- Transaction type
- Amount
- Description or note
- Due date, when present
- Attachment, when present
- Running balance after each entry

#### Ledger calculation

For the simple receivable case:

- **You Gave:** increases the amount the customer owes.
- **You Got:** decreases the amount the customer owes.

Example:

| Ledger entry | Change in amount owed | Running balance |
| ------------ | --------------------: | --------------: |
| Opening due  |               +₹1,000 |          ₹1,000 |
| You Gave     |                 +₹500 |          ₹1,500 |
| You Got      |                 −₹700 |            ₹800 |

The example assumes the customer owes money to the business. If the product supports customer advances or balances in the opposite direction, represent the sign and display label explicitly rather than hiding the difference.

#### Logic

1. Entries are shown oldest to newest or newest to oldest, with a clear running balance.
2. The ledger balance is derived from opening balance and posted ledger entries.
3. Do not calculate a balance by summing unrelated parent and child ledger entries in the customer ledger screen.
4. A transaction must belong to exactly one customer ledger.
5. Ledger entries should retain a stable ID and audit history.
6. Financial corrections should be recorded as reversal/correction entries rather than silently rewriting posted history.
7. The ledger must be usable offline.

---

### 3.5 You Gave transaction

**Meaning:** The business gave goods, services, or credit to the customer, so the customer's amount owed increases.

#### Input fields

- Customer
- Amount (required and greater than zero)
- Date and time
- Description / note (optional)
- Due date (optional)
- Attachment (optional)

#### Logic

1. User selects a customer and enters the amount.
2. The app validates the amount and date.
3. The transaction is saved to the local database immediately.
4. The customer ledger balance increases by the transaction amount.
5. The transaction is added to the synchronization outbox.
6. The app displays a pending-sync indicator until the server confirms synchronization.
7. The transaction remains available offline.

---

### 3.6 You Got transaction

**Meaning:** The business received money from the customer, so the customer's amount owed decreases.

#### Input fields

- Customer
- Amount (required and greater than zero)
- Date and time
- Payment method (cash, UPI, bank transfer, or other)
- Reference number (optional)
- Note (optional)
- Attachment (optional)

#### Logic

1. User selects a customer and enters the amount received.
2. The app validates the amount and date.
3. The receipt is saved locally immediately.
4. The customer's outstanding balance decreases by the amount received.
5. If the amount exceeds the outstanding balance, the app must apply the configured advance/credit policy consistently and display the resulting credit clearly.
6. The receipt is queued for synchronization.
7. A payment receipt can be shared as a PDF or image where supported.

---

### 3.7 Opening balance

**Goal:** Start a customer's ledger with an amount that existed before the customer was added to Tally Lake.

#### Logic

1. Opening balance is captured when creating a customer or through an authorized opening-balance action.
2. The user must specify whether the customer owes the business or the business owes the customer.
3. Store the opening amount, effective date, and optional note.
4. Treat the opening balance as a distinct ledger entry.
5. Do not create a fake historical transaction to represent it.
6. Editing an opening balance after later transactions exist must require confirmation and an auditable adjustment.
7. Opening balances must be included in customer statements and reports.

---

### 3.8 Edit, delete, and share transactions

#### Edit logic

- Allow authorized users to edit permitted transaction fields.
- Record who changed the transaction, when it changed, and the before/after values.
- If a financial field changes, recalculate the ledger balance.
- Synchronize the change as a versioned update.
- If another device has changed the same transaction, detect the version conflict and require a safe resolution.

#### Delete / correction logic

- Do not silently hard-delete a posted financial transaction.
- Prefer a reversal or void action with a reason.
- Preserve the original entry and its audit history.
- Recalculate the balance after the reversal.
- Restrict reversal permissions to authorized members.

#### Share logic

- Allow a transaction or receipt to be shared using the Android share sheet.
- Generate a human-readable summary or PDF.
- WhatsApp can be selected by the user if installed.
- Tally Lake only hands content to the selected app; the user reviews and chooses whether to send it. Tally Lake does not send the message itself.

---

### 3.9 Repayment date / due-date tracking

**Goal:** Track when a customer is expected to pay.

#### Logic

1. A You Gave transaction can optionally have a due date.
2. The customer ledger displays the due date beside the relevant transaction.
3. Show due, overdue, and upcoming items using clear labels.
4. Dashboard summaries can group amounts by due status.
5. Date comparisons use the device's local date and a consistent business timezone.
6. Due dates must be stored in a consistent date format and synchronized without timezone shifts.
7. Do not automatically mark a transaction as paid because its due date has passed.
8. A payment reduces the outstanding amount according to the product's allocation rules.

---

### 3.10 Payment reminders — WhatsApp and SMS handoff

**Goal:** Prepare a payment reminder and open the selected messaging app with the customer's chat/composer and message prefilled. The user remains in control of sending.

#### WhatsApp handoff

1. The user opens a customer ledger or overdue item and taps the WhatsApp reminder icon/button.
2. Generate a message containing the business name, customer name, outstanding amount, and due date when available.
3. Open the WhatsApp chat for that customer's phone number using a supported WhatsApp deep link, with the message text URL-encoded and prefilled in the message input.
4. The user reviews, edits if needed, and manually taps Send in WhatsApp. Sending is optional.
5. If WhatsApp is not installed or the deep link cannot be opened, show a clear fallback, such as copying the message or opening the Android share sheet.

#### SMS handoff

1. The user taps the SMS reminder icon/button.
2. Generate the same type of customer-specific reminder.
3. Open the device's SMS application using an SMS deep link/intent with the customer's phone number and message body prefilled.
4. The user reviews, edits if needed, and manually sends the SMS. Sending is optional.
5. If no compatible SMS application is available, show a clear fallback, such as copying the message.

#### Messaging restrictions

**Important distinction:** WhatsApp Cloud API is permitted for login/verification OTP delivery only. Customer payment reminders and bulk reminders must continue to use local message preparation plus manual WhatsApp/SMS app handoff; do not send those reminders through the Cloud API.

- Do not send messages from the backend or directly from Tally Lake.
- Do not integrate WhatsApp Business Platform API, WhatsApp Business Platform, an SMS gateway, or a third-party messaging provider.
- Do not request or store messaging-provider credentials, access tokens, sender IDs, or API keys.
- Do not claim that a message was sent or delivered. Tally Lake can only confirm that it attempted to open the selected messaging application.
- Do not charge for message preparation or app handoff. Any carrier charges or terms imposed by the user's messaging provider remain outside Tally Lake.

---

### 3.13 Bulk reminders

**Goal:** Prepare reminders for multiple customers.

#### MVP logic

1. Show customers with outstanding or overdue balances.
2. Allow the user to select multiple customers.
3. Generate an individual message for each selected customer using that customer's balance and due-date details.
4. Let the user review each generated message.
5. Open the selected customer's WhatsApp chat or SMS composer with that customer's message prefilled. The user completes sending manually or cancels.
6. Never send messages automatically or in the background. Process selected customers one at a time so the user can review and manually send or cancel each message.

Do not implement coins, credits, paid messaging plans, messaging APIs, or automatic bulk delivery.

---

### 3.14 Customer and business reports (PDF)

**Goal:** Generate useful reports from locally available business data.

#### Customer statement

Include:

- Business details
- Customer details
- Report date range
- Opening balance
- Transactions in date order
- You Gave and You Got totals
- Closing balance
- Due dates where relevant

#### Business reports

MVP reports:

- Customer outstanding balances
- Customer-wise ledger summary
- Date-wise transaction report
- You Gave total
- You Got total
- Cash/UPI/bank receipt summary
- Sales/invoice summary
- Inventory summary
- Overdue customer summary

#### Logic

1. Reports must be generated from the local database so they work offline.
2. Allow date-range filtering.
3. Use the selected business's details and language.
4. Generate PDF files locally.
5. Allow saving or sharing through Android's share sheet.
6. Reports must identify the data's last synchronization time when the device may be showing unsynchronized changes.
7. A report must not claim to be a complete multi-device consolidated report if local unsynchronized changes from other devices are not available.

---

### 3.15 Payment collection — QR and UPI

**Goal:** Make it easy for a customer to pay the business using UPI.

#### MVP scope

- Store the business UPI ID.
- Store the business/merchant display name.
- Generate or display a static UPI QR code.
- Allow the user to share the QR code.
- Optionally create a UPI intent/deep link with payee, amount, and transaction note.
- Allow the business user to record the payment manually after confirming receipt.

#### Logic

1. The business owner configures the UPI ID.
2. The app generates the QR locally from the configured UPI details.
3. A customer scans the QR using their UPI application.
4. Tally Lake does not claim that a payment succeeded merely because the customer opened a UPI app.
5. The business user verifies the payment in their bank/UPI application and records a You Got transaction.
6. The payment reference/UTR can be saved with the receipt.

#### Explicit exclusions

- No payment gateway integration.
- No payment-processing fee charged by Tally Lake.
- No automatic bank reconciliation in the MVP.
- No claim of real-time payment confirmation unless a legitimate provider integration is added later.

UPI applications and banks may apply their own terms. The app itself only displays payment details and records verified receipts.

---

### 3.16 GST and non-GST billing / invoices

**Goal:** Create and share simple business invoices.

#### Invoice fields

- Invoice number
- Invoice date
- Business details
- Customer details
- Item description
- Quantity
- Unit price
- Discount (optional)
- Tax rate and tax amount, where applicable
- Subtotal
- Grand total
- Amount paid
- Balance due
- Notes / terms

#### MVP logic

1. User selects a customer or enters a one-time billing customer.
2. User adds one or more line items.
3. The app calculates line totals, discounts, taxes, and invoice total.
4. The app supports non-GST invoices.
5. GST fields are available when the business is configured for GST invoicing.
6. Invoice numbers are generated per business and must be unique.
7. Invoice data and its line items are saved locally in a single database transaction.
8. Generate a PDF invoice locally.
9. Allow the user to share or print the PDF.
10. Record payment against the invoice without duplicating the corresponding ledger receipt.
11. Store invoice status: draft, issued, partially paid, paid, or cancelled.
12. Issued invoices must not be silently overwritten. Corrections should preserve history.

**Compliance note:** GST invoice fields, tax calculations, mandatory disclosures, and invoice numbering must be validated against the business's actual GST registration and current Indian requirements before production use. The MVP should not claim to be GST-compliant merely because it can print a GSTIN and tax amount.

---

### 3.17 Inventory and stock management

**Goal:** Track products/services and basic stock movement.

#### Item fields

- Item ID
- Name
- SKU/code (optional)
- Category (optional)
- Unit (piece, kg, litre, etc.)
- Purchase price (optional)
- Selling price
- Opening stock
- Current stock
- Low-stock threshold
- Active/archived status

#### Logic

1. User can create, edit, search, and archive items.
2. User can record stock-in and stock-out adjustments.
3. Stock movement records include quantity, date, reason, and optional reference.
4. Creating an invoice with stock-tracked items reduces stock according to the configured invoice workflow.
5. Cancelling or reversing an invoice must reverse its stock movement exactly once.
6. Manual stock adjustments must be auditable.
7. Show low-stock items on the dashboard.
8. Stock data is stored locally and synchronized like other business records.
9. Do not allow negative stock unless the business explicitly enables it.
10. Do not silently change stock values without a stock movement record.

---

### 3.18 Accounting dashboard / business overview

**Goal:** Give the business owner a quick overview of business activity.

#### Dashboard cards

- Total customers
- Total outstanding receivables
- Total payable, if the payable workflow is enabled
- Amount given during selected period
- Amount received during selected period
- Overdue amount
- Number of overdue customers
- Invoice totals
- Low-stock item count
- Recent transactions
- Last successful synchronization time

#### Logic

1. Dashboard figures are calculated from the local database.
2. The dashboard works offline.
3. Provide a date-range filter where relevant.
4. Clearly distinguish current balances from period totals.
5. Do not add the same receipt twice when it is represented both in an invoice payment and a ledger entry.
6. Display a synchronization status indicator so users know whether other devices may have newer data.

---

### 3.19 Multiple devices and synchronization

**Goal:** Keep the same business data available on up to 3–4 approved Android devices.

This is one of the most important features in the application. It must be designed deliberately; simply copying the cloud database over the local database is not safe.

#### Local-first behavior

- Every device has its own local SQLite database.
- All reads and writes for normal app screens use the local database.
- Creating a customer, recording a transaction, generating an invoice, or adjusting stock must work offline.
- Every local change is recorded in a synchronization outbox.
- When internet access is available, a sync worker sends pending changes to the backend.
- The backend validates and stores changes, then returns changes made by other devices.
- The local database applies the returned changes in a transaction.

#### Suggested sync metadata

Every synchronized record should have:

- `id` — globally unique UUID
- `businessId`
- `createdAt`
- `updatedAt`
- `createdByUserId`
- `updatedByUserId`
- `deviceId`
- `version`
- `deletedAt` or an explicit archive/reversal state, where applicable

The sync outbox should contain:

- `id`
- `entityType`
- `entityId`
- `operation`
- `payload`
- `createdAt`
- `attemptCount`
- `lastError`
- `syncStatus`

#### Sync process

1. Detect network availability.
2. Start synchronization when the app opens, returns to foreground, or connectivity is restored.
3. Upload pending local changes in batches.
4. Use idempotency keys so retrying a request cannot create duplicate transactions.
5. Server validates business membership and record ownership.
6. Server commits accepted changes.
7. Client downloads changes after its last synchronization cursor.
8. Client applies remote changes transactionally.
9. Mark successfully uploaded outbox entries as synchronized.
10. Retain failed entries and retry with backoff.
11. Show the last successful sync time and pending-change count.

#### Conflict handling

Use different strategies for different data:

- **Financial ledger entries:** append-only wherever possible. Do not use last-write-wins to overwrite posted financial transactions. Corrections use reversal entries.
- **Payments and allocations:** use database transactions, idempotency, and server-side validation to prevent double allocation.
- **Customer/business profile fields:** version checks; if two devices edit the same record concurrently, surface a conflict or use a clearly defined field-level merge.
- **Inventory:** represent stock changes as movement records. Avoid syncing only a mutable stock total.
- **Invoices:** issued invoices should be immutable except through explicit cancellation/correction workflows.
- **App settings:** use a defined owner-wins or versioned update policy.

#### Multi-device limitations

- A device that has never been activated must connect to the internet once.
- Changes made on one device cannot appear on another until synchronization succeeds.
- If two devices edit the same mutable field offline, the app must detect or resolve the conflict. It must not silently discard financial changes.
- Background sync on Android is best-effort. Also sync when the app opens or returns to the foreground.

---

### 3.20 Staff access and permissions

**Goal:** Let the owner share the business with a small number of trusted members.

#### MVP roles

**Owner / Admin**

- Full access to business settings.
- Invite and revoke members.
- Create and manage customers.
- Record and correct transactions.
- Create invoices.
- Manage inventory.
- View and export reports.
- Manage synchronization and backup settings.

**Staff**

- View customers and ledgers.
- Add customers, if permitted.
- Record You Gave and You Got entries.
- Create invoices, if permitted.
- View inventory.
- Share reminders and reports.
- Cannot invite/revoke users or change owner-level settings.

Keep the role model simple. If the client needs different permissions, add explicit permission flags rather than inventing many roles.

#### Logic

1. Every member belongs to a business.
2. Every API request validates the member's business membership and permission.
3. The local UI hides unavailable actions, but backend authorization remains authoritative.
4. Store the actor's user ID on financial changes.
5. Member revocation is synchronized to devices when they reconnect.
6. Do not rely on a role stored only in local app storage.

---

### 3.21 Automatic backup and data transfer

**Goal:** Protect business data and allow an approved device to be restored.

#### Cloud backup

1. Local data is synchronized to the cloud whenever internet access is available.
2. The backend stores the authoritative synchronized records in PostgreSQL.
3. The app displays the last successful cloud synchronization time.
4. Failed backup/sync attempts remain visible and are retried.
5. The app must warn users if there are unsynchronized local changes before they uninstall the app or reset the device.
6. Do not claim that data is backed up until the server confirms it.

#### Local export and restore

- Provide an owner-only export of business data.
- Export should include the records needed to reconstruct the business: customers, ledger entries, payments, allocations, invoices, invoice items, inventory items, stock movements, and relevant settings.
- Use a versioned backup format.
- Validate the backup before restoring it.
- Do not blindly overwrite newer cloud data with an old backup.
- Consider encrypting exported backups because they contain financial and personal information.

#### New-device transfer

1. Owner invites the new device/member.
2. New device activates online.
3. App downloads the business data from the cloud.
4. App verifies that the initial download completed.
5. App becomes available offline after activation and initial sync.
6. Any locally queued changes are synchronized when connectivity returns.

---

### 3.22 App Lock only

**Goal:** Prevent casual access to the app on a shared or unattended phone.

#### MVP behavior

- Allow the user to enable or disable App Lock.
- Support a local PIN.
- Use Android biometric authentication when available and supported.
- Require the PIN after app restart or after the configured inactivity period.
- Provide a secure PIN reset flow tied to the authenticated account or owner-assisted recovery.
- Store secrets securely; never store the PIN in plain text.
- Do not implement Data Lock as part of this MVP.

App Lock is a local privacy control. It does not replace server-side authentication or device revocation.

---

### 3.23 Language and localization — Telugu and English only

**Goal:** Make the app usable in both Telugu and English.

#### Logic

1. Support exactly two MVP languages: Telugu (`te`) and English (`en`).
2. Allow the user to choose the language in settings.
3. Use English as the initial fallback if no preference is configured.
4. Translate all navigation labels, buttons, forms, validation messages, reminders, and PDF labels.
5. Use locale-aware date, number, and currency formatting.
6. Ensure Telugu fonts render correctly in the app and generated PDFs.
7. Store language preference locally and synchronize it per user/device where appropriate.
8. Customer-entered names, notes, and addresses must not be automatically translated.

---

### 3.24 FAQ only

**Goal:** Provide simple in-app help for common questions.

#### MVP FAQ topics

- How to add a customer
- What You Gave means
- What You Got means
- How opening balance works
- How to create and share an invoice
- How to record a payment
- How to share a payment reminder
- How offline mode works
- What synchronization means
- How to check the last backup time
- How to invite another member
- How to enable or disable App Lock
- How to switch between Telugu and English

#### Logic

- FAQ content is bundled with the app so it is available offline.
- FAQ content is available in Telugu and English.
- Use searchable categories or a simple expandable question list.
- No ticketing system, live chat, paid support, or external support subscription is included.

---

## 4. Parent and sub-customer feature

This is a Tally Lake requirement.

### 4.1 Hierarchy rules

- A parent customer can have multiple sub-customers.
- A sub-customer cannot have sub-customers of its own.
- Only one hierarchy level is supported: parent → direct sub-customers.
- Every parent and every sub-customer has an independent ledger.
- The parent can view a consolidated summary of its own ledger and its direct sub-customers' balances.
- An existing independent customer can be converted into a sub-customer, subject to the rules below.

### 4.2 Conversion rules

- The business owner selects an existing top-level parent.
- A customer cannot become its own parent.
- A customer cannot belong to multiple parents.
- Parent and child must belong to the same business.
- Existing transactions, payments, and ledger history must not be deleted, recreated, or moved.
- The converted customer's balance contributes to the new parent's consolidated view.
- If the customer being converted already has sub-customers, block conversion until those relationships are reassigned.
- Existing unallocated parent payments must not automatically be applied to a newly associated sub-customer.

### 4.3 Parent-level payment behavior

Default behavior:

1. Record a payment received against the parent as an unallocated parent-level payment.
2. Do not immediately change any sub-customer ledger.
3. Allow the owner to allocate the payment manually later.
4. Automatic allocation is an optional setting and is OFF by default.
5. If enabled, allocate oldest outstanding amounts first.
6. Any amount that cannot be allocated remains unallocated.

### 4.4 Data integrity

Represent payment receipt and payment allocation separately:

- `payments` records the actual amount received.
- `payment_allocations` records how much of that payment is applied to each eligible sub-customer.

Total allocations must never exceed the original payment. Allocation operations must be atomic, idempotent, auditable, and scoped to the correct parent and business.

The parent consolidated view must show gross outstanding, unallocated payment credits, and net amount due separately. Do not double-count allocated payments.

---

## 5. Recommended technology stack

The priority is zero recurring cost, offline reliability, and low operational complexity.

### 5.1 Mobile application

| Layer          | Recommendation                                         | Reason                                                    |
| -------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| Framework      | React Native + Expo                                    | Familiar development workflow and Android APK support     |
| Language       | TypeScript                                             | Safer data models and fewer runtime mistakes              |
| Navigation     | Expo Router                                            | File-based navigation                                     |
| Local database | `expo-sqlite`                                          | Persistent relational database that works offline         |
| Secure storage | `expo-secure-store`                                    | Store tokens and small secrets securely                   |
| Network state  | `@react-native-community/netinfo`                      | Detect connectivity changes                               |
| Forms          | React Hook Form + Zod                                  | Form state and validation                                 |
| Server state   | TanStack Query                                         | API requests, retries, cache coordination                 |
| UI             | React Native Paper or NativeWind                       | Choose one UI approach; avoid unnecessary UI dependencies |
| PDF            | `expo-print` / `expo-sharing`                          | Generate and share PDF documents                          |
| Localization   | i18next + react-i18next                                | Telugu and English translations                           |
| App build      | Expo prebuild / EAS local build or native Gradle build | Produce an APK without depending on paid cloud builds     |

**Local database recommendation:** Use `expo-sqlite` as the source of truth for screens and day-to-day writes. Expo documents that the database persists across app restarts. <https://docs.expo.dev/versions/latest/sdk/sqlite/>

### 5.2 Backend, database connectivity, and cloud database

| Layer                       | Recommendation                                                                                    | Responsibility                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API runtime                 | Cloudflare Workers                                                                                | Runs the backend API without managing a continuously running server process                                                                             |
| API framework               | Hono + TypeScript                                                                                 | Defines HTTP routes, middleware, and request handling                                                                                                   |
| Database engine             | PostgreSQL                                                                                        | Relational data, constraints, and transactional financial updates                                                                                       |
| Initial database provider   | Neon PostgreSQL                                                                                   | Initial hosted PostgreSQL provider; keep provider-specific configuration outside application logic                                                      |
| Database connectivity       | Cloudflare Hyperdrive                                                                             | Provides pooled database connectivity from Workers to the configured PostgreSQL provider                                                                |
| PostgreSQL driver           | `pg` (`node-postgres`)                                                                            | Provider-neutral PostgreSQL client used by the backend                                                                                                  |
| ORM and query layer         | Drizzle ORM                                                                                       | Typed schema, queries, and migrations                                                                                                                   |
| Validation                  | Zod                                                                                               | Validate API input and shared data contracts                                                                                                            |
| Authentication              | Application-managed phone-number verification, OTP validation, sessions, and member authorization | OTP delivery uses the Meta WhatsApp Cloud API test number only                                                                                          |
| Authentication OTP delivery | Meta WhatsApp Cloud API test number                                                               | Backend-only; free test allowance intended for up to 5 approved recipient users and 1,000 messages per recipient user per day; never used for reminders |
| Customer reminder handoff   | Android-compatible WhatsApp/SMS deep links or intents                                             | Opens the user's messaging app with a prefilled message; sending is manual and optional                                                                 |
| Database migrations         | Drizzle Kit with version-controlled migrations                                                    | Reproducible schema changes across environments and providers                                                                                           |

#### Database connection requirements

1. The backend must connect to PostgreSQL through Cloudflare Hyperdrive.
2. Use the standard `pg` driver with the connection string supplied by the Hyperdrive binding.
3. Use the standard PostgreSQL driver and Drizzle data-access layer; do not introduce a database-provider-specific query client.
4. Keep database connection initialization in one infrastructure module. Do not create database connections independently inside route handlers or business services.
5. Configure Hyperdrive as a deployment binding. Do not hardcode its connection details in source code.
6. Keep database credentials out of the mobile application and out of committed configuration files.
7. Use the same PostgreSQL driver and Drizzle data-access layer regardless of which PostgreSQL provider hosts the database.

#### Database portability requirements

1. Use standard PostgreSQL data types, constraints, indexes, transactions, and SQL features wherever practical.
2. Do not use Neon-specific APIs, SDKs, branching features, or proprietary database functions in application or business logic.
3. Do not use Supabase-specific APIs such as Supabase Auth, Supabase client queries, or Supabase Storage as core application dependencies.
4. Do not use provider-specific SQL extensions or features unless there is a documented requirement and a provider-neutral fallback.
5. Keep the database schema and all migrations in the project repository. A new environment must be buildable from the migration history without relying on a provider's dashboard state.
6. Use Drizzle schema definitions and reviewed, version-controlled migrations. Do not rely on manually changing production tables.
7. Keep provider connection configuration in deployment settings. A provider change should require connection/binding configuration and data migration, not edits throughout application code.
8. Keep queries and persistence operations inside repository/data-access modules. Business services must depend on application-level repository interfaces, not directly on `pg`, Drizzle connection objects, or provider SDKs.
9. Keep authentication and OTP delivery behind separate application interfaces. Keep customer reminder preparation and WhatsApp/SMS app handoff independent from the WhatsApp Cloud API OTP integration. Do not couple account identity or business rules to a database provider.
10. Use UUID primary keys and avoid depending on provider-generated identifiers or provider-specific sequence behavior.

A PostgreSQL provider change (for example, Neon to Supabase PostgreSQL, AWS RDS, or Railway PostgreSQL) should preserve the application schema, Drizzle data-access code, and business logic wherever the target supports the PostgreSQL features in use. The migration still requires transferring data, configuring the new connection, applying migrations, and validating records, indexes, constraints, and transaction behavior.

### 5.3 Local and cloud database responsibilities

- SQLite on each phone is the local source of truth for screens and offline writes.
- The hosted PostgreSQL database stores synchronized shared data and provides cloud backup.
- Do not require a cloud connection for ordinary bookkeeping operations.
- Keep the local SQLite schema and cloud PostgreSQL schema aligned through explicit, versioned migrations. They may use different SQL dialects; do not assume one migration file can be applied unchanged to both engines.

---

### 5.4 Offline-first architecture

```text
                 ANDROID DEVICE A
        ┌────────────────────────────────┐
        │       React Native + Expo      │
        │                                │
        │  Screens / Forms / Validation  │
        │               │                │
        │               ▼                │
        │          Local SQLite          │
        │               │                │
        │        Sync Outbox Queue       │
        └───────────────┬────────────────┘
                        │ Internet available
                        ▼
                 Cloudflare Worker
                  (Hono API)
                        │
                        ▼
                  PostgreSQL (initially hosted on Neon)
                        ▲
                        │
                 Cloudflare Worker
                        ▲
                        │ Internet available
        ┌───────────────┴────────────────┐
        │       ANDROID DEVICE B         │
        │                                │
        │  React Native + Expo           │
        │               │                │
        │               ▼                │
        │          Local SQLite          │
        │               │                │
        │        Sync Outbox Queue       │
        └────────────────────────────────┘
```

Each device works independently while offline. When connectivity returns, devices exchange changes through the backend and shared cloud database.

### 5.5 Suggested backend modules

- Authentication, OTP generation/verification, and member activation
- Backend WhatsApp Cloud API test-number adapter for authentication OTP delivery only
- Local WhatsApp/SMS customer-reminder preparation and deep-link handoff
- Business and member management
- Customers and parent/sub-customer relationships
- Ledger transactions
- Payments and allocations
- Due dates and reminders (local message preparation and optional WhatsApp/SMS handoff only)
- Invoices and invoice items
- Inventory and stock movements
- Reports
- Synchronization
- Backup and restore

### 5.6 Suggested database tables

At minimum:

- `users`
- `businesses`
- `business_members`
- `devices`
- `invitations`
- `customers`
- `ledger_entries`
- `payments`
- `payment_allocations`
- `invoices`
- `invoice_items`
- `inventory_items`
- `stock_movements`
- `sync_events` or equivalent change log
- `device_sync_cursors`

Use UUIDs generated on the client for records that may be created offline. Add `business_id` to business-owned records and enforce tenant/business scoping in every API query.

---

## 6. Data consistency and synchronization rules

These rules are essential for a bookkeeping application.

1. Local writes must complete without waiting for the cloud.
2. Every offline-created record receives a globally unique ID.
3. Every write that must reach the server is added to a durable local outbox.
4. Sync requests must be idempotent.
5. The server validates business membership and permissions.
6. Financial transactions must not be silently overwritten by another device.
7. Use append-only ledger entries and reversal entries for financial corrections.
8. Use database transactions for payment allocations and invoice posting.
9. Inventory changes must be represented by stock movement records.
10. The app must show pending, syncing, synced, and failed states.
11. Failed sync operations must remain queued and retry safely.
12. A device must never delete its only copy of unsynchronized data because a cloud request failed.
13. Restoring an old backup must not silently overwrite newer synchronized financial data.
14. Device time is not a trusted ordering mechanism by itself. Use server sequence/cursors for synchronization and preserve the original transaction date separately.

---

## 7. Security and privacy

- Use HTTPS for all backend communication.
- Do not embed database credentials or privileged secrets in the APK.
- Store session tokens using secure device storage.
- Use short-lived access tokens and a revocable refresh/session mechanism.
- Enforce business membership and permissions on the backend.
- Use App Lock for local access protection.
- Avoid logging financial details, tokens, or personal information.
- Encrypt sensitive backup exports.
- Keep an audit trail for financial changes and member actions.
- Provide a clear owner-controlled device/member revocation process.
- Understand that offline devices cannot receive immediate revocation updates.

---

## 8. Cost and distribution constraints

The application must not contain subscriptions, paid plans, coins, message credits, in-app purchases, or usage-based charges to its users.

| Component                             |                          Proposed cost | Important limitation                                                                                                                                                    |
| ------------------------------------- | -------------------------------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React Native + Expo                   |                                     ₹0 | Open-source framework; development/build environment still needs a computer                                                                                             |
| Local SQLite                          |                                     ₹0 | Stored on each device; protect against device loss                                                                                                                      |
| Cloudflare Workers Free               |               ₹0 within current limits | Usage limits and terms may change                                                                                                                                       |
| Initial PostgreSQL provider free tier |               ₹0 within current limits | Provider quotas and terms may change; local bookkeeping must remain usable if cloud service is unavailable                                                              |
| Android APK sideloading               |                                     ₹0 | Users must install and update APK manually                                                                                                                              |
| WhatsApp authentication OTP           | ₹0 within Meta's test-number allowance | Test number only; intended free allowance up to 5 approved recipient users and 1,000 messages per recipient user per day, subject to Meta's current limits and policies |
| WhatsApp reminder handoff             |            No Tally Lake messaging API | Opens the customer's WhatsApp chat with a prefilled message; user sends optionally                                                                                      |
| SMS reminder handoff                  |            No Tally Lake messaging API | Opens the device's SMS composer with a prefilled message; carrier charges, if any, are outside Tally Lake                                                               |
| UPI QR display                        |                     ₹0 from Tally Lake | Payment verification remains manual; bank/app terms apply                                                                                                               |

**Important:** “Free tier” means free within a provider's published quotas and policies. It is not a permanent guarantee. Check current limits before release. Keep local data fully usable if a cloud free-tier quota is exhausted or a provider is temporarily unavailable.

### 8.1 APK distribution

- Build an Android APK.
- Share the APK directly with the 3–4 approved users.
- Users install it manually and may need to allow installation from that source.
- For updates, distribute a newer signed APK using the same application ID and signing key.
- Keep the signing key safe. Losing it can prevent seamless updates.
- Include a version number and a simple update procedure in the FAQ.

---

## 9. MVP implementation phases

### Phase 1 — Foundation

- Create Expo React Native TypeScript project.
- Configure navigation and Telugu/English localization.
- Configure SQLite and schema migrations.
- Create business setup and local user/device identity.
- Implement App Lock.
- Create backend API and PostgreSQL schema with version-controlled Drizzle migrations.
- Implement WhatsApp test-number OTP authentication and owner-approved member activation.

### Phase 2 — Core bookkeeping

- Customer management.
- Parent/sub-customer hierarchy.
- Opening balances.
- Customer ledger.
- You Gave and You Got.
- Transaction edit/reversal history.
- Due dates and overdue views.

### Phase 3 — Offline synchronization

- Local outbox.
- Sync API.
- Idempotency.
- Download changes from other devices.
- Conflict handling.
- Sync status and retry behavior.
- Test with two devices and airplane mode.

### Phase 4 — Business features

- Payment reminder sharing.
- Bulk reminder preparation and sharing.
- Customer and business PDF reports.
- UPI QR and payment intent.
- Invoice creation and PDF sharing.
- Inventory and stock movements.
- Dashboard.

### Phase 5 — Backup, permissions, and release

- Staff permissions.
- Cloud backup and restore.
- New-device activation and initial sync.
- FAQ in Telugu and English.
- Security review.
- APK signing and direct distribution.
- Test upgrades using the same signing key.

---

## 10. MVP acceptance checklist

### Offline operation

- [ ] App opens after a member has been activated, without internet.
- [ ] Customer creation works offline.
- [ ] You Gave and You Got entries work offline.
- [ ] Ledger balances update immediately offline.
- [ ] Invoice creation and PDF generation work offline.
- [ ] Inventory changes work offline.
- [ ] Reports use local data and work offline.
- [ ] Pending synchronization is visible.

### Synchronization

- [ ] A transaction created on Device A appears on Device B after sync.
- [ ] A transaction created on Device B appears on Device A after sync.
- [ ] Retrying a failed sync does not duplicate a transaction.
- [ ] Two offline devices cannot silently overwrite financial activity.
- [ ] Payment allocation cannot be duplicated.
- [ ] Unsynchronized data is retained if the server is unavailable.
- [ ] The last successful sync time is visible.

### Business rules

- [ ] Parent can have multiple sub-customers.
- [ ] Sub-customer cannot have its own sub-customers.
- [ ] Each customer has an independent ledger.
- [ ] Parent consolidated balances are correct.
- [ ] Parent payment remains unallocated by default.
- [ ] Manual allocation works and is auditable.
- [ ] Automatic allocation is OFF by default and follows oldest-outstanding-first when enabled.
- [ ] Existing customer conversion preserves all history.

### Cost and distribution

- [ ] No subscription, coins, paid plans, or in-app purchases exist.
- [ ] Authentication OTP is delivered through the Meta WhatsApp Cloud API test number to owner-approved recipient numbers, using the intended free test allowance of up to 5 recipient users and 1,000 messages per recipient user per day, subject to Meta's active limits.
- [ ] OTPs expire after five minutes, are single-use, and are protected by attempt limits and resend cooldowns.
- [ ] WhatsApp API credentials are backend-only and are never included in the APK or source control.
- [ ] The WhatsApp test-number integration is used only for authentication OTPs, never for customer reminders.
- [ ] WhatsApp reminder action opens the correct customer chat with a prefilled message.
- [ ] SMS reminder action opens the SMS composer with the correct recipient and prefilled message.
- [ ] The user must manually send or cancel every prepared message.
- [ ] Tally Lake never sends messages automatically or reports delivery status.
- [ ] No paid SMS gateway or automated customer-messaging integration is required. The only messaging API exception is the Meta WhatsApp Cloud API test number for authentication OTP delivery.
- [ ] App remains usable if cloud free-tier service is unavailable.
- [ ] APK installs on the approved Android devices.
- [ ] APK updates work with the same signing key.

---

---

## 11. Implementation requirements

Build Tally Lake as a single Android application with a local-first architecture.

### Required technology stack

- **Mobile:** React Native, Expo, TypeScript.
- **Local database:** SQLite using `expo-sqlite`.
- **Backend runtime:** Cloudflare Workers.
- **Backend framework:** Hono with TypeScript.
- **Cloud database engine:** PostgreSQL.
- **Initial hosted database provider:** Neon PostgreSQL.
- **Database connectivity from Workers:** Cloudflare Hyperdrive.
- **PostgreSQL driver:** `pg` (`node-postgres`).
- **ORM and query layer:** Drizzle ORM.
- **Schema migrations:** Drizzle Kit and committed migration files.
- **Validation:** Zod.
- **Secure local storage:** `expo-secure-store`.
- **PDF generation and sharing:** `expo-print` and `expo-sharing`.
- **Localization:** i18next with Telugu (`te`) and English (`en`).
- **Authentication OTP:** Meta WhatsApp Cloud API test number, called by the backend only for OTP delivery to owner-approved recipients. Intended free test allowance: up to 5 recipient users and 1,000 messages per recipient user per day, subject to Meta's active limits.
- **Customer reminder handoff:** WhatsApp and SMS deep links/intents open the user's installed messaging application with a prefilled message; sending is always manual and optional.

### Architecture and maintainability rules

- Keep the backend as one modular API application. Do not introduce microservices.
- Keep database initialization and connection handling in one infrastructure module.
- Access PostgreSQL through Hyperdrive using `pg`; do not add a Neon-specific database client.
- Keep persistence code in repositories/data-access modules. Business services must not depend directly on Drizzle, `pg`, or provider SDKs.
- Use application-level interfaces between business services and persistence implementations.
- Keep PostgreSQL schema and migrations version-controlled and reproducible.
- Prefer standard PostgreSQL features. Avoid provider-specific APIs, extensions, and SQL unless explicitly justified.
- Keep authentication independent of the database provider. Use the Meta WhatsApp Cloud API test number only for backend-delivered authentication OTPs. Customer reminder preparation and messaging-app handoff must run on the device and must not call any messaging-provider API.
- Keep all secrets and database credentials in backend deployment configuration, never in the APK or source control.
- Do not add billing infrastructure, payment gateway integrations, paid SMS gateways, or automated customer reminders. The sole messaging API exception is the Meta WhatsApp Cloud API test-number integration for authentication OTP delivery; its credentials must remain backend-only. This authentication exception is allowed and must not be removed or replaced with invitation-code-only activation.

### Required portability outcome

Changing from the initial PostgreSQL provider to another PostgreSQL provider must not require rewriting customer, ledger, payment, invoice, inventory, reporting, or synchronization business logic. The expected migration work is limited to configuring the new PostgreSQL connection/Hyperdrive target, transferring and validating data, and addressing any documented provider-specific infrastructure differences.

If the backend is moved from Cloudflare Workers to a conventional Node.js host in the future, keep the application services, repository contracts, Drizzle schema, and migrations reusable. Only the runtime-specific entry point, environment bindings, and database connection setup should need platform adaptation.

SQLite must support all ordinary bookkeeping operations while offline. Synchronization with the backend and hosted PostgreSQL database must be resumable, idempotent, and safe for financial records.
