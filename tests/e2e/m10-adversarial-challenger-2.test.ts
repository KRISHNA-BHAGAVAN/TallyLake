import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resetTestDb, getActiveTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance, getPendingOutbox } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  saveLocalLedgerEntry,
  getLocalLedger,
  getLocalLedgerEntryById,
  updateLocalLedgerEntry,
  reverseLocalLedgerEntry,
  saveLocalSupplier,
  saveLocalSupplierTransaction,
  getLocalSupplierLedger,
  getLocalSupplierLedgerEntryById,
  updateLocalSupplierLedgerEntry,
  reverseLocalSupplierLedgerEntry,
} from '../../apps/mobile/src/db/local-queries';
import {
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateSupplierBalance,
  calculateSupplierRunningBalances,
  evaluateCalculator,
  reduceCalculatorInput,
} from '../../packages/core/src';
import { validateTransactionForm } from '../../apps/mobile/src/utils/validation';
import { generateUUID } from '../../apps/mobile/src/utils/uuid';
import type {
  Customer,
  Supplier,
  LedgerEntry,
  SupplierLedgerEntry,
} from '../../packages/contracts/src';

describe('Milestone M10 Adversarial Challenger 2: Transaction Edit, Running Balances, Reversal Immutability & Outbox Sync', () => {
  const businessId = '00000000-0000-0000-0000-000000000001';
  const customerId = 'cust-m10-challenger-001';
  const supplierId = 'supp-m10-challenger-001';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);

    // Seed test customer
    const customer: Customer = {
      id: customerId,
      businessId,
      name: 'Challenger Test Customer',
      phone: '+919876543210',
      isParent: true,
      parentCustomerId: null,
      openingBalanceMinor: 0,
      openingBalanceType: null,
      status: 'ACTIVE',
      isArchived: false,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
    };
    await saveLocalCustomer(testDb as any, customer);

    // Seed test supplier
    const supplier: Supplier = {
      id: supplierId,
      businessId,
      name: 'Challenger Test Supplier',
      phone: '+919876543211',
      gstin: '29ABCDE1234F1Z5',
      openingBalanceMinor: 0,
      openingBalanceType: null,
      status: 'ACTIVE',
      isArchived: false,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
    };
    await saveLocalSupplier(testDb as any, supplier);
  });

  // =========================================================================
  // Challenge 1: Running Balance Chronological Integrity
  // =========================================================================
  describe('Challenge 1: Running Balance Chronological Integrity', () => {
    it('creates 5 customer entries on distinct dates, edits entry #2 (+₹500), and verifies exact downstream recalculation', async () => {
      const db = getActiveTestDb()!;

      // 5 entries on different dates
      // Entry 1: 2026-10-01, YOU_GAVE, ₹1,000 (100,000 paise)
      // Entry 2: 2026-10-05, YOU_GOT, ₹300 (30,000 paise)
      // Entry 3: 2026-10-10, YOU_GAVE, ₹800 (80,000 paise)
      // Entry 4: 2026-10-15, YOU_GOT, ₹400 (40,000 paise)
      // Entry 5: 2026-10-20, YOU_GAVE, ₹500 (50,000 paise)
      const entriesData: Array<{
        id: string;
        occurredAt: string;
        entryType: 'YOU_GAVE' | 'YOU_GOT';
        amountMinor: number;
      }> = [
        {
          id: 'c-entry-1',
          occurredAt: '2026-10-01T10:00:00.000Z',
          entryType: 'YOU_GAVE',
          amountMinor: 100000,
        },
        {
          id: 'c-entry-2',
          occurredAt: '2026-10-05T10:00:00.000Z',
          entryType: 'YOU_GOT',
          amountMinor: 30000,
        },
        {
          id: 'c-entry-3',
          occurredAt: '2026-10-10T10:00:00.000Z',
          entryType: 'YOU_GAVE',
          amountMinor: 80000,
        },
        {
          id: 'c-entry-4',
          occurredAt: '2026-10-15T10:00:00.000Z',
          entryType: 'YOU_GOT',
          amountMinor: 40000,
        },
        {
          id: 'c-entry-5',
          occurredAt: '2026-10-20T10:00:00.000Z',
          entryType: 'YOU_GAVE',
          amountMinor: 50000,
        },
      ];

      for (const e of entriesData) {
        await saveLocalLedgerEntry(
          db as any,
          {
            id: e.id,
            businessId,
            customerId,
            entryType: e.entryType,
            amountMinor: e.amountMinor,
            currency: 'INR',
            occurredAt: e.occurredAt,
            description: `Entry ${e.id}`,
            status: 'POSTED',
            createdAt: e.occurredAt,
            updatedAt: e.occurredAt,
          } as LedgerEntry
        );
      }

      // 1. Initial State Verification
      const initialEntries = await getLocalLedger(db as any, customerId);
      assert.equal(initialEntries.length, 5);

      const initialRunning = calculateRunningBalances(initialEntries);
      assert.equal(initialRunning[0].runningBalanceMinor, 100000); // 100,000
      assert.equal(initialRunning[1].runningBalanceMinor, 70000); // 100,000 - 30,000 = 70,000
      assert.equal(initialRunning[2].runningBalanceMinor, 150000); // 70,000 + 80,000 = 150,000
      assert.equal(initialRunning[3].runningBalanceMinor, 110000); // 150,000 - 40,000 = 110,000
      assert.equal(initialRunning[4].runningBalanceMinor, 160000); // 110,000 + 50,000 = 160,000

      const initialBalance = calculateCustomerBalance(initialEntries);
      assert.equal(initialBalance.netBalanceMinor, 160000);
      assert.equal(initialBalance.totalGaveMinor, 230000);
      assert.equal(initialBalance.totalGotMinor, 70000);
      assert.equal(initialBalance.balanceType, 'RECEIVABLE');

      // 2. Action: Edit Entry #2 (increase amount by ₹500, from ₹300 to ₹800, i.e. 80,000 paise)
      await updateLocalLedgerEntry(db as any, {
        id: 'c-entry-2',
        amountMinor: 80000,
        description: 'Edited Entry 2 (+₹500)',
      });

      // 3. Post-Edit Recalculation Verification
      const updatedEntries = await getLocalLedger(db as any, customerId);
      assert.equal(updatedEntries.length, 5);

      const updatedRunning = calculateRunningBalances(updatedEntries);
      // Entry #1: must be untouched
      assert.equal(updatedRunning[0].id, 'c-entry-1');
      assert.equal(updatedRunning[0].runningBalanceMinor, 100000);

      // Entry #2: was 70,000 -> now 100,000 - 80,000 = 20,000
      assert.equal(updatedRunning[1].id, 'c-entry-2');
      assert.equal(updatedRunning[1].amountMinor, 80000);
      assert.equal(updatedRunning[1].runningBalanceMinor, 20000);

      // Entry #3: was 150,000 -> now 20,000 + 80,000 = 100,000
      assert.equal(updatedRunning[2].id, 'c-entry-3');
      assert.equal(updatedRunning[2].runningBalanceMinor, 100000);

      // Entry #4: was 110,000 -> now 100,000 - 40,000 = 60,000
      assert.equal(updatedRunning[3].id, 'c-entry-4');
      assert.equal(updatedRunning[3].runningBalanceMinor, 60000);

      // Entry #5: was 160,000 -> now 60,000 + 50,000 = 110,000
      assert.equal(updatedRunning[4].id, 'c-entry-5');
      assert.equal(updatedRunning[4].runningBalanceMinor, 110000);

      // Net balance check: was 160,000 -> now 110,000
      const updatedBalance = calculateCustomerBalance(updatedEntries);
      assert.equal(updatedBalance.netBalanceMinor, 110000);
      assert.equal(updatedBalance.totalGaveMinor, 230000);
      assert.equal(updatedBalance.totalGotMinor, 120000);
      assert.equal(updatedBalance.balanceType, 'RECEIVABLE');
    });

    it('creates 5 supplier entries on distinct dates, edits entry #2 (+₹500), and verifies exact supplier payable recalculation', async () => {
      const db = getActiveTestDb()!;

      // Supplier ledger math: Closing due = Opening due + You Got - You Gave
      // Entry 1: 2026-10-01, YOU_GOT, ₹1,000 (100,000 paise) -> Payable = 100,000
      // Entry 2: 2026-10-05, YOU_GAVE, ₹300 (30,000 paise)   -> Payable = 70,000
      // Entry 3: 2026-10-10, YOU_GOT, ₹800 (80,000 paise)   -> Payable = 150,000
      // Entry 4: 2026-10-15, YOU_GAVE, ₹400 (40,000 paise)  -> Payable = 110,000
      // Entry 5: 2026-10-20, YOU_GOT, ₹500 (50,000 paise)   -> Payable = 160,000
      const suppData: Array<{
        id: string;
        occurredAt: string;
        entryType: 'YOU_GOT' | 'YOU_GAVE';
        amountMinor: number;
      }> = [
        {
          id: 's-entry-1',
          occurredAt: '2026-10-01T10:00:00.000Z',
          entryType: 'YOU_GOT',
          amountMinor: 100000,
        },
        {
          id: 's-entry-2',
          occurredAt: '2026-10-05T10:00:00.000Z',
          entryType: 'YOU_GAVE',
          amountMinor: 30000,
        },
        {
          id: 's-entry-3',
          occurredAt: '2026-10-10T10:00:00.000Z',
          entryType: 'YOU_GOT',
          amountMinor: 80000,
        },
        {
          id: 's-entry-4',
          occurredAt: '2026-10-15T10:00:00.000Z',
          entryType: 'YOU_GAVE',
          amountMinor: 40000,
        },
        {
          id: 's-entry-5',
          occurredAt: '2026-10-20T10:00:00.000Z',
          entryType: 'YOU_GOT',
          amountMinor: 50000,
        },
      ];

      for (const s of suppData) {
        await saveLocalSupplierTransaction(
          db as any,
          {
            id: s.id,
            businessId,
            supplierId,
            entryType: s.entryType,
            amountMinor: s.amountMinor,
            currency: 'INR',
            occurredAt: s.occurredAt,
            description: `Supplier Entry ${s.id}`,
            status: 'POSTED',
            isSynced: false,
            version: 1,
            createdAt: s.occurredAt,
            updatedAt: s.occurredAt,
          } as SupplierLedgerEntry
        );
      }

      // Initial running balances
      const initialSuppEntries = await getLocalSupplierLedger(db as any, supplierId);
      const initialSuppRunning = calculateSupplierRunningBalances(initialSuppEntries);
      assert.equal(initialSuppRunning[0].runningBalanceMinor, 100000);
      assert.equal(initialSuppRunning[1].runningBalanceMinor, 70000);
      assert.equal(initialSuppRunning[2].runningBalanceMinor, 150000);
      assert.equal(initialSuppRunning[3].runningBalanceMinor, 110000);
      assert.equal(initialSuppRunning[4].runningBalanceMinor, 160000);

      // Edit supplier entry #2: Increase YOU_GAVE by ₹500 (from 30,000 to 80,000 paise)
      await updateLocalSupplierLedgerEntry(db as any, {
        id: 's-entry-2',
        amountMinor: 80000,
        description: 'Edited Supplier Entry 2 (+₹500 paid)',
      });

      const updatedSuppEntries = await getLocalSupplierLedger(db as any, supplierId);
      const updatedSuppRunning = calculateSupplierRunningBalances(updatedSuppEntries);

      // Entry #1: untouched
      assert.equal(updatedSuppRunning[0].runningBalanceMinor, 100000);
      // Entry #2: was 70,000 -> now 100,000 - 80,000 = 20,000
      assert.equal(updatedSuppRunning[1].amountMinor, 80000);
      assert.equal(updatedSuppRunning[1].runningBalanceMinor, 20000);
      // Entry #3: was 150,000 -> now 20,000 + 80,000 = 100,000
      assert.equal(updatedSuppRunning[2].runningBalanceMinor, 100000);
      // Entry #4: was 110,000 -> now 100,000 - 40,000 = 60,000
      assert.equal(updatedSuppRunning[3].runningBalanceMinor, 60000);
      // Entry #5: was 160,000 -> now 60,000 + 50,000 = 110,000
      assert.equal(updatedSuppRunning[4].runningBalanceMinor, 110000);

      const updatedSuppBalance = calculateSupplierBalance(updatedSuppEntries);
      assert.equal(updatedSuppBalance.netBalanceMinor, 110000);
      assert.equal(updatedSuppBalance.balanceType, 'PAYABLE');
    });

    it('verifies chronological re-ordering when occurredAt date is modified', async () => {
      const db = getActiveTestDb()!;

      // 3 initial entries
      await saveLocalLedgerEntry(
        db as any,
        {
          id: 'chrono-1',
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 10000,
          currency: 'INR',
          occurredAt: '2026-10-01T10:00:00.000Z',
          description: 'Chrono 1',
          status: 'POSTED',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        } as LedgerEntry
      );

      await saveLocalLedgerEntry(
        db as any,
        {
          id: 'chrono-2',
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 20000,
          currency: 'INR',
          occurredAt: '2026-10-02T10:00:00.000Z',
          description: 'Chrono 2',
          status: 'POSTED',
          createdAt: '2026-10-02T10:00:00.000Z',
          updatedAt: '2026-10-02T10:00:00.000Z',
        } as LedgerEntry
      );

      await saveLocalLedgerEntry(
        db as any,
        {
          id: 'chrono-3',
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 30000,
          currency: 'INR',
          occurredAt: '2026-10-03T10:00:00.000Z',
          description: 'Chrono 3',
          status: 'POSTED',
          createdAt: '2026-10-03T10:00:00.000Z',
          updatedAt: '2026-10-03T10:00:00.000Z',
        } as LedgerEntry
      );

      // Initial running: chrono-1 (10,000), chrono-2 (30,000), chrono-3 (60,000)
      const list1 = calculateRunningBalances(await getLocalLedger(db as any, customerId));
      assert.equal(list1[0].id, 'chrono-1');
      assert.equal(list1[1].id, 'chrono-2');
      assert.equal(list1[2].id, 'chrono-3');
      assert.equal(list1[2].runningBalanceMinor, 60000);

      // Move chrono-1 to AFTER chrono-3 by updating occurredAt to 2026-10-10
      await updateLocalLedgerEntry(db as any, {
        id: 'chrono-1',
        occurredAt: '2026-10-10T10:00:00.000Z',
      });

      const list2 = calculateRunningBalances(await getLocalLedger(db as any, customerId));
      // Expected new order: chrono-2 (20,000), chrono-3 (50,000), chrono-1 (60,000)
      assert.equal(list2[0].id, 'chrono-2');
      assert.equal(list2[0].runningBalanceMinor, 20000);

      assert.equal(list2[1].id, 'chrono-3');
      assert.equal(list2[1].runningBalanceMinor, 50000);

      assert.equal(list2[2].id, 'chrono-1');
      assert.equal(list2[2].runningBalanceMinor, 60000);
    });
  });

  // =========================================================================
  // Challenge 2: Reversal Immutability
  // =========================================================================
  describe('Challenge 2: Reversal Immutability', () => {
    it('strictly rejects updating a reversed customer ledger entry and leaves DB row untouched', async () => {
      const db = getActiveTestDb()!;
      const entryId = 'rev-test-cust-1';

      await saveLocalLedgerEntry(
        db as any,
        {
          id: entryId,
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 50000,
          currency: 'INR',
          occurredAt: '2026-10-01T12:00:00.000Z',
          description: 'Original text',
          status: 'POSTED',
          createdAt: '2026-10-01T12:00:00.000Z',
          updatedAt: '2026-10-01T12:00:00.000Z',
        } as LedgerEntry
      );

      // Reverse it
      await reverseLocalLedgerEntry(entryId, 'Mistaken transaction');

      // Verify status is REVERSED
      const reversedEntry = await getLocalLedgerEntryById(db as any, entryId);
      assert.ok(reversedEntry);
      assert.equal(reversedEntry.status, 'REVERSED');
      assert.equal(reversedEntry.reversalReason, 'Mistaken transaction');

      // Attempt to update - MUST throw
      await assert.rejects(
        async () => {
          await updateLocalLedgerEntry(db as any, {
            id: entryId,
            amountMinor: 999999,
            description: 'Illicit edit on reversed entry',
          });
        },
        {
          name: 'Error',
          message: `Cannot edit reversed ledger entry: ${entryId}`,
        }
      );

      // Verify SQLite row was NOT corrupted or updated
      const row = await db.getFirstAsync<any>(`SELECT * FROM ledger_entries WHERE id = ?`, [
        entryId,
      ]);
      assert.equal(row.amount_minor, 50000);
      assert.equal(row.description, 'Original text');
      assert.equal(row.status, 'REVERSED');
      assert.equal(row.reversal_reason, 'Mistaken transaction');
    });

    it('strictly rejects updating a reversed supplier ledger entry and leaves DB row untouched', async () => {
      const db = getActiveTestDb()!;
      const entryId = 'rev-test-supp-1';

      await saveLocalSupplierTransaction(
        db as any,
        {
          id: entryId,
          businessId,
          supplierId,
          entryType: 'YOU_GOT',
          amountMinor: 75000,
          currency: 'INR',
          occurredAt: '2026-10-01T12:00:00.000Z',
          description: 'Supplier original',
          status: 'POSTED',
          isSynced: false,
          version: 1,
          createdAt: '2026-10-01T12:00:00.000Z',
          updatedAt: '2026-10-01T12:00:00.000Z',
        } as SupplierLedgerEntry
      );

      // Reverse it
      await reverseLocalSupplierLedgerEntry(entryId, 'Supplier cancelled invoice');

      const reversedEntry = await getLocalSupplierLedgerEntryById(db as any, entryId);
      assert.ok(reversedEntry);
      assert.equal(reversedEntry.status, 'REVERSED');
      assert.equal(reversedEntry.reversalReason, 'Supplier cancelled invoice');

      // Attempt update - MUST throw
      await assert.rejects(
        async () => {
          await updateLocalSupplierLedgerEntry(db as any, {
            id: entryId,
            amountMinor: 123456,
            description: 'Tampered supplier text',
          });
        },
        {
          name: 'Error',
          message: `Cannot edit reversed supplier ledger entry: ${entryId}`,
        }
      );

      // Verify row in supplier_ledger_entries unchanged
      const row = await db.getFirstAsync<any>(
        `SELECT * FROM supplier_ledger_entries WHERE id = ?`,
        [entryId]
      );
      assert.equal(row.amount_minor, 75000);
      assert.equal(row.description, 'Supplier original');
      assert.equal(row.status, 'REVERSED');
      assert.equal(row.reversal_reason, 'Supplier cancelled invoice');
    });

    it('strictly throws when attempting to update non-existent ledger entry', async () => {
      const db = getActiveTestDb()!;
      const randomId = 'non-existent-uuid-999';

      await assert.rejects(
        async () => {
          await updateLocalLedgerEntry(db as any, {
            id: randomId,
            amountMinor: 1000,
          });
        },
        {
          name: 'Error',
          message: `Ledger entry not found: ${randomId}`,
        }
      );

      await assert.rejects(
        async () => {
          await updateLocalSupplierLedgerEntry(db as any, {
            id: randomId,
            amountMinor: 1000,
          });
        },
        {
          name: 'Error',
          message: `Supplier ledger entry not found: ${randomId}`,
        }
      );
    });
  });

  // =========================================================================
  // Challenge 3: Non-Destructive Deletion & Audit Trail
  // =========================================================================
  describe('Challenge 3: Non-Destructive Deletion & Audit Trail', () => {
    it('verifies deleting customer entry sets status=REVERSED without dropping row, and running balance excludes it', async () => {
      const db = getActiveTestDb()!;

      // 3 entries: Entry A (Gave ₹100), Entry B (Got ₹40), Entry C (Gave ₹60)
      await saveLocalLedgerEntry(
        db as any,
        {
          id: 'del-c-1',
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 10000,
          currency: 'INR',
          occurredAt: '2026-10-01T10:00:00.000Z',
          status: 'POSTED',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        } as LedgerEntry
      );

      await saveLocalLedgerEntry(
        db as any,
        {
          id: 'del-c-2',
          businessId,
          customerId,
          entryType: 'YOU_GOT',
          amountMinor: 4000,
          currency: 'INR',
          occurredAt: '2026-10-02T10:00:00.000Z',
          status: 'POSTED',
          createdAt: '2026-10-02T10:00:00.000Z',
          updatedAt: '2026-10-02T10:00:00.000Z',
        } as LedgerEntry
      );

      await saveLocalLedgerEntry(
        db as any,
        {
          id: 'del-c-3',
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 6000,
          currency: 'INR',
          occurredAt: '2026-10-03T10:00:00.000Z',
          status: 'POSTED',
          createdAt: '2026-10-03T10:00:00.000Z',
          updatedAt: '2026-10-03T10:00:00.000Z',
        } as LedgerEntry
      );

      // Deletion action via reversal
      await reverseLocalLedgerEntry('del-c-2', 'User deleted entry');

      // 1. Verify row still exists in SQLite (non-destructive)
      const countRow = await db.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) as count FROM ledger_entries WHERE id = ?`,
        ['del-c-2']
      );
      assert.equal(countRow?.count, 1, 'Row must NOT be deleted from ledger_entries');

      const entryRow = await db.getFirstAsync<any>(`SELECT * FROM ledger_entries WHERE id = ?`, [
        'del-c-2',
      ]);
      assert.equal(entryRow.status, 'REVERSED');
      assert.equal(entryRow.reversal_reason, 'User deleted entry');
      assert.ok(entryRow.updated_at);

      // 2. Verify all entries are returned in ledger query for audit trail
      const allEntries = await getLocalLedger(db as any, customerId);
      assert.equal(allEntries.length, 3, 'Audit trail preserves all 3 records');

      // 3. Verify running balances: del-c-2 is excluded from balance accumulation
      const runningList = calculateRunningBalances(allEntries);
      assert.equal(runningList[0].id, 'del-c-1');
      assert.equal(runningList[0].runningBalanceMinor, 10000);

      // Reversed entry does NOT alter running balance
      assert.equal(runningList[1].id, 'del-c-2');
      assert.equal(runningList[1].status, 'REVERSED');
      assert.equal(runningList[1].runningBalanceMinor, 10000); // remains 10000 (not 6000!)

      // Next entry adds 6000 directly to 10000
      assert.equal(runningList[2].id, 'del-c-3');
      assert.equal(runningList[2].runningBalanceMinor, 16000); // 10000 + 6000 = 16000

      // 4. Verify net customer balance
      const balance = calculateCustomerBalance(allEntries);
      assert.equal(balance.totalGaveMinor, 16000); // 10000 + 6000
      assert.equal(balance.totalGotMinor, 0); // del-c-2 is excluded!
      assert.equal(balance.netBalanceMinor, 16000);
      assert.equal(balance.balanceType, 'RECEIVABLE');
    });

    it('verifies deleting supplier entry sets status=REVERSED without dropping row, and running balance excludes it', async () => {
      const db = getActiveTestDb()!;

      // 2 entries
      await saveLocalSupplierTransaction(
        db as any,
        {
          id: 'del-s-1',
          businessId,
          supplierId,
          entryType: 'YOU_GOT',
          amountMinor: 20000,
          currency: 'INR',
          occurredAt: '2026-10-01T10:00:00.000Z',
          status: 'POSTED',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        } as SupplierLedgerEntry
      );

      await saveLocalSupplierTransaction(
        db as any,
        {
          id: 'del-s-2',
          businessId,
          supplierId,
          entryType: 'YOU_GOT',
          amountMinor: 15000,
          currency: 'INR',
          occurredAt: '2026-10-02T10:00:00.000Z',
          status: 'POSTED',
          createdAt: '2026-10-02T10:00:00.000Z',
          updatedAt: '2026-10-02T10:00:00.000Z',
        } as SupplierLedgerEntry
      );

      await reverseLocalSupplierLedgerEntry('del-s-1', 'Duplicate invoice');

      // Verify row exists
      const countRow = await db.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) as count FROM supplier_ledger_entries WHERE id = ?`,
        ['del-s-1']
      );
      assert.equal(countRow?.count, 1, 'Row must persist in supplier_ledger_entries');

      const allEntries = await getLocalSupplierLedger(db as any, supplierId);
      assert.equal(allEntries.length, 2);

      const runningList = calculateSupplierRunningBalances(allEntries);
      assert.equal(runningList[0].id, 'del-s-1');
      assert.equal(runningList[0].status, 'REVERSED');
      assert.equal(runningList[0].runningBalanceMinor, 0); // excluded

      assert.equal(runningList[1].id, 'del-s-2');
      assert.equal(runningList[1].runningBalanceMinor, 15000);

      const bal = calculateSupplierBalance(allEntries);
      assert.equal(bal.netBalanceMinor, 15000);
      assert.equal(bal.balanceType, 'PAYABLE');
    });
  });

  // =========================================================================
  // Challenge 4: Outbox Synchronization
  // =========================================================================
  describe('Challenge 4: Outbox Synchronization', () => {
    it('verifies editing a customer entry enqueues an UPDATE mutation in sync_outbox with valid payload', async () => {
      const db = getActiveTestDb()!;
      const entryId = 'outbox-cust-edit-1';

      await saveLocalLedgerEntry(
        db as any,
        {
          id: entryId,
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 50000,
          currency: 'INR',
          occurredAt: '2026-10-01T10:00:00.000Z',
          description: 'Original note',
          status: 'POSTED',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        } as LedgerEntry
      );

      // Perform edit
      await updateLocalLedgerEntry(db as any, {
        id: entryId,
        amountMinor: 75000,
        entryType: 'YOU_GAVE',
        description: 'Modified note',
        paymentMethod: 'UPI',
        reference: 'UPI/987654321',
      });

      // Query outbox mutations for this entry
      const outboxRows = await db.getAllAsync<any>(
        `SELECT * FROM sync_outbox WHERE entity_type = 'LEDGER_ENTRY' AND entity_id = ? ORDER BY created_at ASC`,
        [entryId]
      );

      // Must have INSERT (initial) and UPDATE (from edit)
      assert.equal(outboxRows.length, 2);
      const updateMutation = outboxRows[1];
      assert.equal(updateMutation.operation, 'UPDATE');
      assert.equal(updateMutation.sync_status, 'PENDING');

      // Verify payload
      const payload = JSON.parse(updateMutation.payload);
      assert.equal(payload.id, entryId);
      assert.equal(payload.customerId, customerId);
      assert.equal(payload.businessId, businessId);
      assert.equal(payload.entryType, 'YOU_GAVE');
      assert.equal(payload.amountMinor, 75000);
      assert.equal(payload.description, 'Modified note');
      assert.equal(payload.paymentMethod, 'UPI');
      assert.equal(payload.reference, 'UPI/987654321');
      assert.ok(payload.updatedAt);
    });

    it('verifies editing a supplier entry enqueues an UPDATE mutation in sync_outbox with incremented version and valid payload', async () => {
      const db = getActiveTestDb()!;
      const entryId = 'outbox-supp-edit-1';

      await saveLocalSupplierTransaction(
        db as any,
        {
          id: entryId,
          businessId,
          supplierId,
          entryType: 'YOU_GOT',
          amountMinor: 100000,
          currency: 'INR',
          occurredAt: '2026-10-01T10:00:00.000Z',
          description: 'Supplier order #1',
          status: 'POSTED',
          isSynced: false,
          version: 1,
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        } as SupplierLedgerEntry
      );

      // Perform edit
      await updateLocalSupplierLedgerEntry(db as any, {
        id: entryId,
        amountMinor: 125000,
        description: 'Supplier order #1 (adjusted items)',
        paymentMethod: 'BANK_TRANSFER',
        reference: 'NEFT-556677',
      });

      // Query outbox mutations for this supplier entry
      const outboxRows = await db.getAllAsync<any>(
        `SELECT * FROM sync_outbox WHERE entity_type = 'SUPPLIER_LEDGER_ENTRY' AND entity_id = ? ORDER BY created_at ASC`,
        [entryId]
      );

      assert.equal(outboxRows.length, 2);
      const updateMutation = outboxRows[1];
      assert.equal(updateMutation.operation, 'UPDATE');
      assert.equal(updateMutation.sync_status, 'PENDING');

      const payload = JSON.parse(updateMutation.payload);
      assert.equal(payload.id, entryId);
      assert.equal(payload.supplierId, supplierId);
      assert.equal(payload.businessId, businessId);
      assert.equal(payload.amountMinor, 125000);
      assert.equal(payload.description, 'Supplier order #1 (adjusted items)');
      assert.equal(payload.paymentMethod, 'BANK_TRANSFER');
      assert.equal(payload.reference, 'NEFT-556677');
      assert.equal(payload.version, 2, 'Version must be incremented to 2 on edit');
      assert.ok(payload.updatedAt);
    });

    it('verifies reversing an entry enqueues a REVERSED UPDATE mutation into sync_outbox', async () => {
      const db = getActiveTestDb()!;
      const entryId = 'outbox-rev-cust-1';

      await saveLocalLedgerEntry(
        db as any,
        {
          id: entryId,
          businessId,
          customerId,
          entryType: 'YOU_GOT',
          amountMinor: 35000,
          currency: 'INR',
          occurredAt: '2026-10-01T10:00:00.000Z',
          status: 'POSTED',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        } as LedgerEntry
      );

      await reverseLocalLedgerEntry(entryId, 'Audit cancellation');

      const outboxRows = await db.getAllAsync<any>(
        `SELECT * FROM sync_outbox WHERE entity_type = 'LEDGER_ENTRY' AND entity_id = ? AND operation = 'UPDATE'`,
        [entryId]
      );
      assert.equal(outboxRows.length, 1);
      const payload = JSON.parse(outboxRows[0].payload);
      assert.equal(payload.id, entryId);
      assert.equal(payload.status, 'REVERSED');
      assert.equal(payload.reversalReason, 'Audit cancellation');
    });

    it('verifies sequential mutation order: INSERT -> UPDATE -> REVERSAL in outbox', async () => {
      const db = getActiveTestDb()!;
      const entryId = 'seq-outbox-cust-1';

      // 1. Insert
      await saveLocalLedgerEntry(
        db as any,
        {
          id: entryId,
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 10000,
          currency: 'INR',
          occurredAt: '2026-10-01T10:00:00.000Z',
          status: 'POSTED',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        } as LedgerEntry
      );

      // 2. Edit
      await updateLocalLedgerEntry(db as any, {
        id: entryId,
        amountMinor: 15000,
      });

      // 3. Delete/Reversal
      await reverseLocalLedgerEntry(entryId, 'Final cancellation');

      const pending = await getPendingOutbox(100);
      const entryMutations = pending.filter((m) => m.entity_id === entryId);

      assert.equal(entryMutations.length, 3);
      assert.equal(entryMutations[0].operation, 'INSERT');
      assert.equal(entryMutations[1].operation, 'UPDATE');
      assert.equal(entryMutations[2].operation, 'UPDATE');

      const p0 = JSON.parse(entryMutations[0].payload);
      const p1 = JSON.parse(entryMutations[1].payload);
      const p2 = JSON.parse(entryMutations[2].payload);

      assert.equal(p0.amountMinor, 10000);
      assert.equal(p1.amountMinor, 15000);
      assert.equal(p2.status, 'REVERSED');
    });
  });

  // =========================================================================
  // Challenge 5: Remediation — Transaction Screens Calculator UI Integration & SQLite Persistence
  // =========================================================================
  describe('Challenge 5: Remediation — Transaction Screens Calculator UI Integration & SQLite Persistence', () => {
    const rootDir = process.cwd();

    // Helper simulating the exact customer transaction screen save pipeline
    const simulateCustomerScreenSave = async (params: {
      db: any;
      customerId: string;
      amountExpr: string;
      entryType?: 'YOU_GAVE' | 'YOU_GOT';
      description?: string;
    }) => {
      const {
        db,
        customerId,
        amountExpr,
        entryType = 'YOU_GAVE',
        description = 'Test Entry',
      } = params;
      const errors: Record<string, string> = {};

      // 1. Live preview evaluation as computed during render in transaction.tsx (lines 88-92)
      const calcResult = evaluateCalculator(amountExpr);

      // 2. Pre-save validation guard in handleSave (lines 222-236)
      if (amountExpr.trim()) {
        const calc = evaluateCalculator(amountExpr);
        if (!calc.isValid) {
          const errorMsg =
            calc.error === 'DIVISION_BY_ZERO'
              ? 'Cannot divide by zero.'
              : calc.error === 'MAX_BOUND_EXCEEDED'
                ? 'Amount cannot exceed ₹10,00,00,000.'
                : calc.error === 'NEGATIVE_AMOUNT'
                  ? 'Amount cannot be negative.'
                  : 'Please enter a valid amount.';
          errors.amount = errorMsg;
          return { success: false, errors, entryId: null, amountMinor: null };
        }
      }

      // 3. Amount resolution for form validation (lines 238-241)
      const finalAmount =
        calcResult.isValid && calcResult.result !== null ? String(calcResult.result) : amountExpr;

      // 4. Form validation (lines 243-254)
      const validation = validateTransactionForm({
        amount: finalAmount,
        description,
        isGave: entryType === 'YOU_GAVE',
      });

      if (!validation.valid) {
        return { success: false, errors: validation.errors, entryId: null, amountMinor: null };
      }

      // 5. SQLite Persistence (lines 282-305)
      const newEntryId = generateUUID();
      const now = new Date().toISOString();
      const entry: LedgerEntry = {
        id: newEntryId,
        businessId,
        customerId,
        entryType,
        amountMinor: validation.amountMinor,
        currency: 'INR',
        occurredAt: now,
        dueDate: null,
        description,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalLedgerEntry(db, entry);
      return {
        success: true,
        errors: {},
        entryId: newEntryId,
        amountMinor: validation.amountMinor,
      };
    };

    // Helper simulating the exact supplier transaction screen save pipeline
    const simulateSupplierScreenSave = async (params: {
      db: any;
      supplierId: string;
      amountExpr: string;
      entryType?: 'YOU_GAVE' | 'YOU_GOT';
      description?: string;
    }) => {
      const {
        db,
        supplierId,
        amountExpr,
        entryType = 'YOU_GOT',
        description = 'Supplier Entry',
      } = params;
      const errors: Record<string, string> = {};

      const calcResult = evaluateCalculator(amountExpr);

      if (amountExpr.trim()) {
        const calc = evaluateCalculator(amountExpr);
        if (!calc.isValid) {
          const errorMsg =
            calc.error === 'DIVISION_BY_ZERO'
              ? 'Cannot divide by zero.'
              : calc.error === 'MAX_BOUND_EXCEEDED'
                ? 'Amount cannot exceed ₹10,00,00,000.'
                : calc.error === 'NEGATIVE_AMOUNT'
                  ? 'Amount cannot be negative.'
                  : 'Please enter a valid amount.';
          errors.amount = errorMsg;
          return { success: false, errors, entryId: null, amountMinor: null };
        }
      }

      const finalAmount =
        calcResult.isValid && calcResult.result !== null ? String(calcResult.result) : amountExpr;

      const validation = validateTransactionForm({
        amount: finalAmount,
        description,
        isGave: entryType === 'YOU_GAVE',
      });

      if (!validation.valid) {
        return { success: false, errors: validation.errors, entryId: null, amountMinor: null };
      }

      const newEntryId = generateUUID();
      const now = new Date().toISOString();
      const entry: SupplierLedgerEntry = {
        id: newEntryId,
        businessId,
        supplierId,
        entryType,
        amountMinor: validation.amountMinor,
        currency: 'INR',
        occurredAt: now,
        dueDate: null,
        description,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalSupplierTransaction(db, entry);
      return {
        success: true,
        errors: {},
        entryId: newEntryId,
        amountMinor: validation.amountMinor,
      };
    };

    // Helper simulating the exact customer transaction edit pipeline
    const simulateCustomerScreenEdit = async (params: {
      db: any;
      entryId: string;
      amountExpr: string;
      entryType?: 'YOU_GAVE' | 'YOU_GOT';
      description?: string;
    }) => {
      const {
        db,
        entryId,
        amountExpr,
        entryType = 'YOU_GAVE',
        description = 'Updated Entry',
      } = params;
      const errors: Record<string, string> = {};
      const calcResult = evaluateCalculator(amountExpr);

      if (amountExpr.trim()) {
        const calc = evaluateCalculator(amountExpr);
        if (!calc.isValid) {
          const errorMsg =
            calc.error === 'DIVISION_BY_ZERO'
              ? 'Cannot divide by zero.'
              : calc.error === 'MAX_BOUND_EXCEEDED'
                ? 'Amount cannot exceed ₹10,00,00,000.'
                : calc.error === 'NEGATIVE_AMOUNT'
                  ? 'Amount cannot be negative.'
                  : 'Please enter a valid amount.';
          errors.amount = errorMsg;
          return { success: false, errors, amountMinor: null };
        }
      }

      const finalAmount =
        calcResult.isValid && calcResult.result !== null ? String(calcResult.result) : amountExpr;

      const validation = validateTransactionForm({
        amount: finalAmount,
        description,
        isGave: entryType === 'YOU_GAVE',
      });

      if (!validation.valid) {
        return { success: false, errors: validation.errors, amountMinor: null };
      }

      await updateLocalLedgerEntry(db, {
        id: entryId,
        amountMinor: validation.amountMinor,
        entryType,
        description,
      });

      return { success: true, errors: {}, amountMinor: validation.amountMinor };
    };

    // -----------------------------------------------------------------------
    // Sub-test 1: Multi-Operator Precedence Persistence
    // -----------------------------------------------------------------------
    it('1.1: simulates entering "100 + 50 * 2" without pressing = and saving: persists ₹200 (20,000 paise), strictly NOT ₹300 (30,000 paise)', async () => {
      const db = getActiveTestDb()!;

      // Simulate live typing via 20-key keypad reducer
      const keys = ['1', '0', '0', '+', '5', '0', '*', '2'];
      let typedExpr = '';
      for (const k of keys) {
        typedExpr = reduceCalculatorInput(typedExpr, k);
      }
      assert.equal(typedExpr, '100+50*2');

      // Execute save directly without pressing '='
      const res = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: typedExpr,
        entryType: 'YOU_GAVE',
        description: 'Multi-operator precedence test',
      });

      assert.equal(res.success, true);
      assert.ok(res.entryId);
      assert.equal(res.amountMinor, 20000, 'Calculated amount must be ₹200 (20,000 paise)');
      assert.notEqual(res.amountMinor, 30000, 'Must NOT evaluate left-to-right as ₹300');

      // Verify direct SQLite row persistence
      const row = await db.getFirstAsync<any>(
        'SELECT id, customer_id, amount_minor, entry_type FROM ledger_entries WHERE id = ?',
        [res.entryId]
      );
      assert.ok(row, 'Row must exist in SQLite ledger_entries');
      assert.equal(row.amount_minor, 20000, 'SQLite must store exactly 20,000 paise');
      assert.notEqual(row.amount_minor, 30000, 'SQLite must NOT store 30,000 paise');

      // Verify customer ledger running balance
      const ledger = await getLocalLedger(customerId);
      const balance = calculateCustomerBalance(ledger);
      assert.equal(balance.netBalanceMinor, 20000);
    });

    it('1.2: simulates supplier screen entering "200 - 100 / 2" without pressing = and saving: persists ₹150 (15,000 paise), strictly NOT ₹50 (5,000 paise)', async () => {
      const db = getActiveTestDb()!;

      const keys = ['2', '0', '0', '-', '1', '0', '0', '/', '2'];
      let typedExpr = '';
      for (const k of keys) {
        typedExpr = reduceCalculatorInput(typedExpr, k);
      }
      assert.equal(typedExpr, '200-100/2');

      const res = await simulateSupplierScreenSave({
        db,
        supplierId,
        amountExpr: typedExpr,
        entryType: 'YOU_GOT',
        description: 'Supplier precedence test',
      });

      assert.equal(res.success, true);
      assert.ok(res.entryId);
      assert.equal(res.amountMinor, 15000, 'Calculated amount must be ₹150 (15,000 paise)');
      assert.notEqual(res.amountMinor, 5000, 'Must NOT evaluate left-to-right as ₹50');

      // Verify SQLite row
      const row = await db.getFirstAsync<any>(
        'SELECT id, supplier_id, amount_minor FROM supplier_ledger_entries WHERE id = ?',
        [res.entryId]
      );
      assert.ok(row);
      assert.equal(row.amount_minor, 15000);

      const suppLedger = await getLocalSupplierLedger(supplierId);
      const suppBal = calculateSupplierBalance(suppLedger);
      assert.equal(suppBal.netBalanceMinor, 15000);
    });

    // -----------------------------------------------------------------------
    // Sub-test 2: Percentage Entries Persistence
    // -----------------------------------------------------------------------
    it('2.1: simulates entering "500 * 10%" without pressing = and saving: persists ₹50 (5,000 paise)', async () => {
      const db = getActiveTestDb()!;

      const keys = ['5', '0', '0', '*', '1', '0', '%'];
      let typedExpr = '';
      for (const k of keys) {
        typedExpr = reduceCalculatorInput(typedExpr, k);
      }
      assert.equal(typedExpr, '500*10%');

      const res = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: typedExpr,
        entryType: 'YOU_GAVE',
        description: 'Percentage multiplication test',
      });

      assert.equal(res.success, true);
      assert.equal(res.amountMinor, 5000, '500 * 10% must be ₹50 (5,000 paise)');

      const row = await db.getFirstAsync<any>(
        'SELECT amount_minor FROM ledger_entries WHERE id = ?',
        [res.entryId]
      );
      assert.equal(row.amount_minor, 5000);
    });

    it('2.2: simulates entering "200 + 18%" without pressing = and saving: persists ₹236 (23,600 paise)', async () => {
      const db = getActiveTestDb()!;

      const keys = ['2', '0', '0', '+', '1', '8', '%'];
      let typedExpr = '';
      for (const k of keys) {
        typedExpr = reduceCalculatorInput(typedExpr, k);
      }
      assert.equal(typedExpr, '200+18%');

      const res = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: typedExpr,
        entryType: 'YOU_GAVE',
        description: 'Contextual GST markup test',
      });

      assert.equal(res.success, true);
      assert.equal(res.amountMinor, 23600, '200 + 18% must be ₹236 (23,600 paise)');

      const row = await db.getFirstAsync<any>(
        'SELECT amount_minor FROM ledger_entries WHERE id = ?',
        [res.entryId]
      );
      assert.equal(row.amount_minor, 23600);
    });

    it('2.3: simulates entering "200 - 10%" (contextual discount) without pressing = and saving: persists ₹180 (18,000 paise)', async () => {
      const db = getActiveTestDb()!;

      const keys = ['2', '0', '0', '-', '1', '0', '%'];
      let typedExpr = '';
      for (const k of keys) {
        typedExpr = reduceCalculatorInput(typedExpr, k);
      }
      assert.equal(typedExpr, '200-10%');

      const res = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: typedExpr,
        entryType: 'YOU_GAVE',
        description: 'Contextual discount test',
      });

      assert.equal(res.success, true);
      assert.equal(res.amountMinor, 18000, '200 - 10% must be ₹180 (18,000 paise)');

      const row = await db.getFirstAsync<any>(
        'SELECT amount_minor FROM ledger_entries WHERE id = ?',
        [res.entryId]
      );
      assert.equal(row.amount_minor, 18000);
    });

    it('2.4: simulates entering "100 + 50 * 10%" without pressing = and saving: persists ₹105 (10,500 paise)', async () => {
      const db = getActiveTestDb()!;

      const expr = '100 + 50 * 10%';
      const res = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: expr,
        entryType: 'YOU_GAVE',
        description: 'Mixed precedence + percentage test',
      });

      assert.equal(res.success, true);
      assert.equal(res.amountMinor, 10500, '100 + 50 * 10% must evaluate to ₹105 (10,500 paise)');

      const row = await db.getFirstAsync<any>(
        'SELECT amount_minor FROM ledger_entries WHERE id = ?',
        [res.entryId]
      );
      assert.equal(row.amount_minor, 10500);
    });

    // -----------------------------------------------------------------------
    // Sub-test 3: Division by Zero Rejection & SQLite Non-Persistence
    // -----------------------------------------------------------------------
    it('3.1: simulates entering "100 / 0" and saving: save is blocked, error displayed, zero entries written to SQLite', async () => {
      const db = getActiveTestDb()!;

      // Record baseline count
      const beforeCount = await db.getFirstAsync<{ cnt: number }>(
        'SELECT count(*) as cnt FROM ledger_entries WHERE customer_id = ?',
        [customerId]
      );

      const res = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: '100 / 0',
        entryType: 'YOU_GAVE',
      });

      assert.equal(res.success, false, 'Save must be blocked on division by zero');
      assert.equal(res.errors.amount, 'Cannot divide by zero.');

      // Check SQLite row count unchanged
      const afterCount = await db.getFirstAsync<{ cnt: number }>(
        'SELECT count(*) as cnt FROM ledger_entries WHERE customer_id = ?',
        [customerId]
      );
      assert.equal(afterCount?.cnt, beforeCount?.cnt, 'Zero rows should be added to SQLite');

      // Verify no mutation added to sync outbox
      const pendingOutbox = await getPendingOutbox(100);
      const divZeroMutations = pendingOutbox.filter((m) => m.entity_id === res.entryId);
      assert.equal(divZeroMutations.length, 0);
    });

    it('3.2: simulates pressing = key on "100 / 0": surfaces "Cannot divide by zero." error without corrupting amountExpr', () => {
      const amountExpr = '100 / 0';
      const calc = evaluateCalculator(amountExpr);
      assert.equal(calc.isValid, false);
      assert.equal(calc.error, 'DIVISION_BY_ZERO');

      // Simulate handleKeypadEvaluate
      let displayedError = '';
      let currentExpr = amountExpr;
      if (calc.isValid && calc.result !== null) {
        currentExpr = String(calc.result);
      } else if (calc.error === 'DIVISION_BY_ZERO') {
        displayedError = 'Cannot divide by zero.';
      }

      assert.equal(displayedError, 'Cannot divide by zero.');
      assert.equal(currentExpr, '100 / 0', 'Expression must NOT be corrupted to NaN or Infinity');
    });

    it('3.3: simulates supplier transaction entering "50 + 20 / 0" and saving: blocked with division by zero error, zero DB rows added', async () => {
      const db = getActiveTestDb()!;

      const beforeCount = await db.getFirstAsync<{ cnt: number }>(
        'SELECT count(*) as cnt FROM supplier_ledger_entries WHERE supplier_id = ?',
        [supplierId]
      );

      const res = await simulateSupplierScreenSave({
        db,
        supplierId,
        amountExpr: '50 + 20 / 0',
      });

      assert.equal(res.success, false);
      assert.equal(res.errors.amount, 'Cannot divide by zero.');

      const afterCount = await db.getFirstAsync<{ cnt: number }>(
        'SELECT count(*) as cnt FROM supplier_ledger_entries WHERE supplier_id = ?',
        [supplierId]
      );
      assert.equal(afterCount?.cnt, beforeCount?.cnt);
    });

    // -----------------------------------------------------------------------
    // Sub-test 4: Syntax Errors Rejection & SQLite Non-Persistence
    // -----------------------------------------------------------------------
    it('4.1: simulates entering "100 ++ 50" and saving: save is blocked with error, zero entries written to SQLite', async () => {
      const db = getActiveTestDb()!;

      const beforeCount = await db.getFirstAsync<{ cnt: number }>(
        'SELECT count(*) as cnt FROM ledger_entries WHERE customer_id = ?',
        [customerId]
      );

      const res = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: '100 ++ 50',
      });

      assert.equal(res.success, false, 'Save must be blocked on syntax error');
      assert.equal(res.errors.amount, 'Please enter a valid amount.');

      const afterCount = await db.getFirstAsync<{ cnt: number }>(
        'SELECT count(*) as cnt FROM ledger_entries WHERE customer_id = ?',
        [customerId]
      );
      assert.equal(afterCount?.cnt, beforeCount?.cnt);
    });

    it('4.2: simulates other malformed syntax expressions ("100 */ 50", "100 +- 50", "100 %% 50", "10..5"): all blocked from saving', async () => {
      const db = getActiveTestDb()!;
      const invalidExpressions = [
        '100 */ 50',
        '100 +- 50',
        '100 %% 50',
        '10..5',
        '+100',
        '100+*50',
      ];

      for (const expr of invalidExpressions) {
        const res = await simulateCustomerScreenSave({
          db,
          customerId,
          amountExpr: expr,
        });

        assert.equal(res.success, false, `Save must be blocked for syntax error "${expr}"`);
        assert.ok(res.errors.amount, `Error message expected for "${expr}"`);
      }
    });

    // -----------------------------------------------------------------------
    // Sub-test 5: Transaction Edit Mode with Calculator Expressions
    // -----------------------------------------------------------------------
    it('5.1: simulates editing an existing transaction using "500 * 10%": updates SQLite to ₹50 (5,000 paise)', async () => {
      const db = getActiveTestDb()!;

      // 1. Create initial transaction of ₹100 (10,000 paise)
      const initRes = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: '100',
        entryType: 'YOU_GAVE',
        description: 'Original purchase',
      });
      assert.equal(initRes.success, true);
      const entryId = initRes.entryId!;

      // Verify initial balance is 10000 paise
      let ledger = await getLocalLedger(customerId);
      assert.equal(calculateCustomerBalance(ledger).netBalanceMinor, 10000);

      // 2. Edit entry to "500 * 10%" without pressing '='
      const editRes = await simulateCustomerScreenEdit({
        db,
        entryId,
        amountExpr: '500 * 10%',
        entryType: 'YOU_GAVE',
        description: 'Edited to percentage discount',
      });

      assert.equal(editRes.success, true);
      assert.equal(editRes.amountMinor, 5000);

      // 3. Verify SQLite DB row updated
      const row = await db.getFirstAsync<any>(
        'SELECT amount_minor, description FROM ledger_entries WHERE id = ?',
        [entryId]
      );
      assert.equal(row.amount_minor, 5000);
      assert.equal(row.description, 'Edited to percentage discount');

      // 4. Verify customer balance updated dynamically
      ledger = await getLocalLedger(customerId);
      assert.equal(calculateCustomerBalance(ledger).netBalanceMinor, 5000);
    });

    it('5.2: simulates editing an existing transaction with "100 / 0": blocked with error and preserves existing DB amount', async () => {
      const db = getActiveTestDb()!;

      const initRes = await simulateCustomerScreenSave({
        db,
        customerId,
        amountExpr: '50',
        entryType: 'YOU_GAVE',
      });
      const entryId = initRes.entryId!;

      // Attempt to edit to 100 / 0
      const editRes = await simulateCustomerScreenEdit({
        db,
        entryId,
        amountExpr: '100 / 0',
      });

      assert.equal(editRes.success, false);
      assert.equal(editRes.errors.amount, 'Cannot divide by zero.');

      // Check DB row unchanged
      const row = await db.getFirstAsync<any>(
        'SELECT amount_minor FROM ledger_entries WHERE id = ?',
        [entryId]
      );
      assert.equal(row.amount_minor, 5000, 'Original amount of 5000 paise must remain intact');
    });

    // -----------------------------------------------------------------------
    // Sub-test 6: Static Analysis & Architectural Invariants
    // -----------------------------------------------------------------------
    it('6.1: verifies customer and supplier transaction screens strictly do NOT import legacy evaluateExpression', () => {
      const custFile = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx'),
        'utf8'
      );
      const suppFile = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/suppliers/[id]/transaction.tsx'),
        'utf8'
      );

      assert.equal(
        custFile.includes('evaluateExpression'),
        false,
        'customers/[id]/transaction.tsx must NOT import or reference evaluateExpression'
      );
      assert.equal(
        suppFile.includes('evaluateExpression'),
        false,
        'suppliers/[id]/transaction.tsx must NOT import or reference evaluateExpression'
      );

      assert.equal(
        custFile.includes('evaluateCalculator'),
        true,
        'customers/[id]/transaction.tsx must import evaluateCalculator'
      );
      assert.equal(
        suppFile.includes('evaluateCalculator'),
        true,
        'suppliers/[id]/transaction.tsx must import evaluateCalculator'
      );
    });

    it('6.2: verifies transaction screens guard formula display with hasOperator = /[+\\-*/%×÷]/.test(amountExpr)', () => {
      const custFile = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx'),
        'utf8'
      );
      const suppFile = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/suppliers/[id]/transaction.tsx'),
        'utf8'
      );

      assert.match(custFile, /hasOperator\s*=\s*\/\[\+\\-\*\/%×÷\]\/\.test\(amountExpr\)/);
      assert.match(suppFile, /hasOperator\s*=\s*\/\[\+\\-\*\/%×÷\]\/\.test\(amountExpr\)/);
    });
  });
});
