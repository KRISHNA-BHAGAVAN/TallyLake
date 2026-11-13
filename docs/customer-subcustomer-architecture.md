# Customer and Sub-Customer Architecture

## Functional and Business Requirements

**Project:** Bookkeeping application  
**Feature:** Parent and sub-customer management  
**Status:** Confirmed requirements  
**Version:** 1.1

---

## 1. Purpose

Allow a business owner to group related customer accounts under one main customer (the **parent customer**).

Each parent and each sub-customer keeps its own independent ledger. The parent also provides a consolidated view of its own balance and the balances of its direct sub-customers.

The feature supports payments received centrally from a parent customer. These payments may remain unallocated, be allocated manually later, or be allocated automatically when the relevant application setting is enabled.

## 2. Confirmed decisions

The following decisions define the agreed scope.

### 2.1 Customer hierarchy

1. A parent customer can have multiple sub-customers.
2. A sub-customer cannot have sub-customers of its own.
3. The hierarchy has exactly two levels: parent and direct sub-customer.

### 2.2 Ledgers and balances

4. Every parent customer has its own independent ledger.
5. Every sub-customer has its own independent ledger.
6. The parent can view a consolidated summary of its own balance and the balances of its direct sub-customers.

### 2.3 Customer conversion

7. An existing independent customer can be converted into a sub-customer, subject to the rules in Section 7.

### 2.4 Parent-level payments

8. By default, a payment received against a parent is recorded as an unallocated parent-level payment. It is not immediately applied to sub-customer ledgers.
9. The business owner can manually allocate an unallocated payment later.
10. Automatic allocation is optional and controlled by an application setting. It is **OFF by default**.
11. When automatic allocation is enabled, the payment is allocated using the oldest-outstanding-first rule in Section 6.4.

## 3. Customer hierarchy

### 3.1 Supported structure

The application supports one parent level and one child level only.

```text
ABC Enterprises (Parent)
├── Branch 1 (Sub-customer)
├── Branch 2 (Sub-customer)
└── Branch 3 (Sub-customer)

XYZ Traders (Independent customer)
```

A parent can have multiple direct sub-customers. A sub-customer cannot act as a parent.

An independent customer has `parentCustomerId = null`. A sub-customer has a `parentCustomerId` that references its parent.

### 3.2 Ledger ownership

- Every parent has its own ledger for transactions recorded directly against that parent.
- Every sub-customer has its own independent ledger.
- Every transaction belongs to exactly one customer ledger.
- Transactions recorded for a branch remain in that branch's ledger. They must not be copied into the parent ledger.
- The parent page may show a consolidated summary, but that summary must not merge or duplicate the underlying ledger entries.

### 3.3 Consolidated balance example

ABC Enterprises has the following balances:

| Customer account                                    | Outstanding balance |
| --------------------------------------------------- | ------------------: |
| ABC Enterprises — parent ledger                     |              ₹1,000 |
| Branch 1                                            |              ₹5,000 |
| Branch 2                                            |              ₹3,000 |
| Branch 3                                            |              ₹2,000 |
| **Combined outstanding before unallocated credits** |         **₹11,000** |

The combined outstanding is the sum of the parent's own ledger balance and the balances of its direct sub-customers. The application must handle debit and credit signs consistently.

## 4. Customer creation and management

### 4.1 Create an independent customer

The business owner can create a normal independent customer. Its `parentCustomerId` is `null`.

### 4.2 Create a sub-customer

The business owner can create a customer as a sub-customer by selecting an existing eligible parent.

Validate that:

- A parent is selected.
- The parent belongs to the same business or tenant.
- The selected parent is a top-level customer.
- A sub-customer is never selected as a parent.
- A customer is not assigned as its own parent.
- A customer belongs to no more than one parent.

### 4.3 Customer list and detail pages

The customer list should group sub-customers under their parent. Parent groups should be expandable and collapsible where appropriate.

The parent detail page should show:

- The parent's own ledger balance.
- Its list of sub-customers.
- Each sub-customer's individual outstanding balance.
- A consolidated financial summary.
- Parent-level payment history, including unallocated payments and allocations.
- An action to add a sub-customer.

The sub-customer detail page should show its own ledger, transaction history, current outstanding balance, and parent customer for context. It must not mix in transactions belonging to its parent or sibling accounts.

## 5. Ledger and balance behavior

### 5.1 Independent ledgers

A sub-customer's transactions, balance, and history must remain independently accessible. The parent also retains its own ledger; the parent ledger is not a replacement for the child ledgers.

### 5.2 Parent consolidated view

The parent view must summarize:

- Transactions and balance recorded directly against the parent.
- Each direct sub-customer's transactions and balance.
- Payments received at the parent level that have not yet been allocated.
- The net consolidated amount due.

Unallocated parent-level credits must be shown separately. They must not be silently represented as payments in individual sub-customer ledgers.

Use the following calculation:

```text
Gross consolidated outstanding
  = Parent ledger outstanding
  + Sum of direct sub-customer outstanding balances

Net consolidated due
  = Gross consolidated outstanding
  - Unallocated parent-level payment credits
```

The UI must display gross outstanding and unallocated credits separately so the net figure is understandable. The consolidated view is a reporting summary and must not create duplicate ledger transactions.

## 6. Payment handling

### 6.1 Automatic allocation setting

Provide an application setting that controls automatic allocation of payments received against a parent customer.

- **Default value: OFF.**
- When OFF, record the payment against the parent as an unallocated parent-level payment or credit.
- When OFF, do not change any sub-customer ledger balance.
- When ON, allocate the payment across eligible sub-customer outstanding balances using the oldest-outstanding-first rule.
- Explain the setting clearly to the business owner.
- Keep manual review and allocation available even when automatic allocation is enabled.

### 6.2 Default behavior: record without immediate allocation

Example balances before payment:

| Sub-customer | Outstanding balance |
| ------------ | ------------------: |
| Branch 1     |              ₹5,000 |
| Branch 2     |              ₹3,000 |
| Branch 3     |              ₹2,000 |
| **Total**    |         **₹10,000** |

ABC Enterprises pays ₹7,000.

With automatic allocation **OFF**:

1. Record one payment of ₹7,000 against ABC Enterprises (the parent).
2. Keep the payment unallocated.
3. Do not change the ledgers or balances of Branch 1, Branch 2, or Branch 3.
4. Show ₹7,000 as an unallocated parent-level payment credit.
5. Allow the business owner to allocate some or all of the payment later. Allocation is optional.

The parent summary should show:

| Summary item                                |     Amount |
| ------------------------------------------- | ---------: |
| Sub-customer outstanding (gross)            |    ₹10,000 |
| Unallocated parent payment credit           |     ₹7,000 |
| **Net amount due after unallocated credit** | **₹3,000** |

Until an allocation is made, the individual branch balances remain ₹5,000, ₹3,000, and ₹2,000.

### 6.3 Manual allocation later

The business owner can open an unallocated payment and choose one or more eligible sub-customers to receive allocations.

Example: allocate the ₹7,000 payment as follows.

| Sub-customer        | Amount allocated |
| ------------------- | ---------------: |
| Branch 1            |           ₹4,000 |
| Branch 2            |           ₹2,000 |
| Branch 3            |           ₹1,000 |
| **Total allocated** |       **₹7,000** |

After allocation:

- Branch 1's outstanding balance becomes ₹1,000.
- Branch 2's outstanding balance becomes ₹1,000.
- Branch 3's outstanding balance becomes ₹1,000.
- The payment's unallocated amount becomes ₹0.
- The original payment remains a single payment record, linked to its allocation records.

Partial allocation is allowed. Any amount not allocated remains an unallocated parent-level credit.

### 6.4 Automatic allocation: oldest outstanding first

When automatic allocation is ON, allocate a parent-level payment across eligible outstanding items belonging to the parent's direct sub-customers, in oldest-first order.

1. Identify eligible outstanding items.
2. Sort them by the agreed due-date rule, oldest first.
3. Apply as much of the payment as possible to the oldest outstanding item.
4. If money remains, continue to the next oldest item.
5. Stop when the payment is exhausted or no eligible outstanding amount remains.
6. Keep any remaining payment amount as an unallocated parent-level credit.

The implementation must define which date determines the order, such as the original due date. Use the same rule consistently; do not rely on arbitrary database ordering.

Example outstanding items:

| Sub-customer | Order  | Amount due |
| ------------ | ------ | ---------: |
| Branch 2     | Oldest |     ₹3,000 |
| Branch 1     | Next   |     ₹5,000 |
| Branch 3     | Newest |     ₹2,000 |

Payment received: **₹7,000**

| Allocation          |     Amount |
| ------------------- | ---------: |
| Branch 2 — oldest   |     ₹3,000 |
| Branch 1 — next     |     ₹4,000 |
| Branch 3 — newest   |         ₹0 |
| **Total allocated** | **₹7,000** |

Remaining balances: Branch 2 — ₹0; Branch 1 — ₹1,000; Branch 3 — ₹2,000.

### 6.5 Payment data integrity

Represent the receipt of money separately from the distribution of that money.

- A **payment** records the actual amount received.
- A **payment allocation** records the amount applied to a particular customer ledger.

Suggested conceptual model:

**`payments`**

- `id`
- `tenantId`
- `customerId` — the parent customer for a parent-level receipt
- `amount`
- `paymentDate`
- `paymentMethod`
- `reference`
- `notes`
- `createdAt`

**`payment_allocations`**

- `id`
- `paymentId`
- `customerId` — the sub-customer whose ledger receives the allocation
- `amount`
- `createdAt`

A payment can have no allocations, one allocation, or multiple allocations.

```text
unallocatedAmount
  = payment.amount - sum(payment allocation amounts)
```

Validation rules:

- Total allocations must never exceed the original payment amount.
- Every allocation must reference a customer eligible under the payment's parent.
- Do not allocate more than the eligible outstanding amount unless customer advances or overpayments are explicitly supported and defined.
- Persist a payment and its allocation changes atomically in a database transaction.
- Prevent the same portion of a payment from being allocated more than once.
- Preserve an audit trail of allocation, reallocation, and reversal actions.
- Correct or reverse financial activity using auditable reversal entries. Do not silently delete posted financial history.

## 7. Convert an existing customer into a sub-customer

### 7.1 Supported conversion

An existing independent customer can become a sub-customer of an existing top-level parent.

This operation changes the relationship between customer records. It does not merge the records or recreate their transactions.

### 7.2 Conversion rules

1. The customer being converted must currently be independent.
2. The business owner must select an existing eligible top-level parent.
3. A customer cannot become its own parent.
4. A customer cannot belong to multiple parents.
5. The parent and child must belong to the same business or tenant.
6. Existing transactions, payments, and ledger history must remain intact. Do not delete or recreate them.
7. The converted customer's existing balance must be included in the new parent's consolidated balance.
8. If the customer being converted already has sub-customers, block the conversion until those sub-customers have been reassigned or otherwise resolved.
9. Do not automatically allocate an existing unallocated parent payment to the newly associated sub-customer.

### 7.3 Conversion example

Before conversion, all three customers are independent:

| Customer        | Outstanding balance |
| --------------- | ------------------: |
| ABC Enterprises |             ₹10,000 |
| ABC Branch 1    |              ₹5,000 |
| ABC Branch 2    |              ₹3,000 |

After converting ABC Branch 1 and ABC Branch 2 into sub-customers of ABC Enterprises:

```text
ABC Enterprises (Parent)
├── ABC Branch 1 — ₹5,000
└── ABC Branch 2 — ₹3,000
```

ABC Enterprises' consolidated outstanding becomes ₹18,000, assuming all three balances are positive amounts owed to the business. The branch ledgers and their historical transactions remain unchanged.

### 7.4 Change or remove a parent relationship

An authorized business owner should be able to change a sub-customer's parent or make the sub-customer independent, subject to the same hierarchy validations.

Changing the relationship must not:

- Move or duplicate historical ledger transactions.
- Delete payment records.
- Automatically allocate unallocated payments.
- Change the underlying amount owed by the customer.

If the parent has unallocated payments, show a warning before changing or removing its sub-customer relationships. The business owner may need to review those credits. Do not silently reassign them.

### 7.5 Conversion is not merging

- **Conversion or re-parenting** changes the relationship between existing customer records while preserving both records and their histories.
- **Merging** combines duplicate customer records and may require a separate, carefully audited migration of transactions.

Customer merging is outside the scope of this feature.

## 8. Reports and application presentation

### 8.1 Parent consolidated report

The parent report should show:

- The parent's own ledger balance.
- Each sub-customer's balance.
- Gross combined outstanding.
- Unallocated parent-level payment credits.
- Net consolidated amount due.
- Payment history and allocation status.

Unallocated credits must not be hidden inside sub-customer balances.

### 8.2 Sub-customer report

A sub-customer report should contain only that sub-customer's ledger entries, amounts owed and received, payments allocated to it, current outstanding balance, and transaction history.

It may identify the parent customer for context, but must not include sibling transactions.

### 8.3 Payment history

Show each payment's status clearly:

- Unallocated.
- Partially allocated.
- Fully allocated.
- Automatically allocated.
- Manually allocated.

For each payment, show the original amount, allocation breakdown, remaining unallocated amount, date, method, and reference where available.

## 9. Suggested data model

Use one customers table or collection with a self-reference.

**`customers`**

- `id`
- `tenantId`
- `name`
- `phone`
- `parentCustomerId` — nullable reference to another customer
- `createdAt`
- `updatedAt`

For this one-level hierarchy:

- `parentCustomerId = null` means the customer is independent or top-level.
- A non-null `parentCustomerId` means the customer is a sub-customer.
- A parent must have `parentCustomerId = null`.
- A sub-customer cannot itself be a parent.

Enforce tenant boundaries and hierarchy rules at the service or database level. Where supported, use database constraints and transactions in addition to application validation.

The existing ledger or transaction model should continue to reference the customer that owns each transaction. Do not create a separate ledger for the parent-child relationship.

Use the separate `payments` and `payment_allocations` concepts described in Section 6.5 for centralized receipts and their distribution.

## 10. Implementation safeguards

- Calculate balances from authoritative ledger and payment records. Do not blindly add cached parent and child balances.
- Do not double-count a payment that has already been allocated to child ledgers.
- When a payment is allocated, reduce its unallocated amount by exactly the allocated amount.
- When an allocation is reversed, restore the corresponding unallocated amount or create the appropriate auditable correction.
- Scope all customer and payment operations to the correct tenant or business.
- Use atomic database transactions when relationship changes or payment allocations affect multiple records.
- Prevent circular relationships and any hierarchy deeper than the supported two levels.
- Preserve financial history. Never silently delete or rewrite posted ledger activity.

## 11. Out of scope for the initial implementation

- Sub-customers having their own sub-customers.
- Unlimited or deeper customer hierarchies.
- Merging duplicate customer records.
- Automatically allocating an existing unallocated payment merely because a customer is converted or re-parented.
- Treating an unallocated parent-level payment as a payment in an individual sub-customer ledger.

## 12. Acceptance criteria

The feature is ready for acceptance when:

1. A business owner can create an independent customer.
2. A business owner can create multiple sub-customers under one parent.
3. A sub-customer cannot have sub-customers of its own.
4. Every customer has an independent ledger.
5. The parent page shows its own balance, each direct sub-customer's balance, and a correct consolidated summary.
6. An existing independent customer can be converted into a sub-customer without losing or recreating history.
7. A customer that already has sub-customers cannot be converted until those relationships are resolved.
8. A parent-level payment is recorded as unallocated by default.
9. An unallocated payment does not change individual sub-customer ledger balances.
10. A business owner can optionally allocate an unallocated payment to one or more eligible sub-customers later.
11. Automatic allocation can be enabled or disabled in application settings and is OFF by default.
12. When enabled, automatic allocation follows oldest-outstanding-first ordering.
13. Any amount that cannot be allocated remains unallocated.
14. Reports distinguish gross outstanding, allocated payments, unallocated credits, and net consolidated due.
15. Payment and allocation operations preserve financial integrity and an auditable history.

---

## 13. Implementation note

This document defines the agreed product behavior and conceptual data model. Exact API routes, database-specific schemas, UI components, permission roles, and migration scripts should be designed against the existing application's architecture before implementation.
