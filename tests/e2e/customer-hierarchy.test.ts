import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateHierarchyAssignment,
  CustomerHierarchyNode,
} from '../../packages/core/src/hierarchy';
import { CustomerSchema } from '../../packages/contracts/src/customer';

describe('Tier 1: F01 — Strict Two-Level Customer Hierarchy', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  it('allows creating an independent top-level customer (parentCustomerId is null)', () => {
    const parent: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const result = validateHierarchyAssignment({
      customer: parent,
      targetParent: null,
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(result.valid, true);
  });

  it('allows creating a sub-customer under an eligible top-level parent', () => {
    const parent: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const subCustomer: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const result = validateHierarchyAssignment({
      customer: subCustomer,
      targetParent: parent,
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(result.valid, true);
  });

  it('allows a parent customer to have multiple direct sub-customers', () => {
    const parent: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const branch1: CustomerHierarchyNode = { id: crypto.randomUUID(), businessId };
    const branch2: CustomerHierarchyNode = { id: crypto.randomUUID(), businessId };
    const branch3: CustomerHierarchyNode = { id: crypto.randomUUID(), businessId };

    const r1 = validateHierarchyAssignment({
      customer: branch1,
      targetParent: parent,
      existingSubCustomersOfCustomer: [],
    });
    const r2 = validateHierarchyAssignment({
      customer: branch2,
      targetParent: parent,
      existingSubCustomersOfCustomer: [],
    });
    const r3 = validateHierarchyAssignment({
      customer: branch3,
      targetParent: parent,
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(r1.valid, true);
    assert.equal(r2.valid, true);
    assert.equal(r3.valid, true);
  });

  it('rejects self-parenting where a customer is assigned as its own parent', () => {
    const customerId = crypto.randomUUID();
    const customer: CustomerHierarchyNode = {
      id: customerId,
      businessId,
    };

    const result = validateHierarchyAssignment({
      customer,
      targetParent: customer,
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(result.valid, false);
    assert.match(result.error!, /cannot be its own parent/i);
  });

  it('enforces that a sub-customer belongs to at most one parent', () => {
    const subCustomer = CustomerSchema.parse({
      id: crypto.randomUUID(),
      businessId,
      name: 'Branch Store',
      parentCustomerId: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // parentCustomerId is a single UUID string, not an array or multi-link
    assert.equal(typeof subCustomer.parentCustomerId, 'string');
  });
});

describe('Tier 1: F02 — Prevention of Multi-Level Nesting & Cross-Tenant Leakage', () => {
  const tenantA = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const tenantB = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';

  it('rejects attempts to add a sub-customer under an existing sub-customer (prevents 3 levels)', () => {
    const grandParent: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
      parentCustomerId: null,
    };

    const parentSubCustomer: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
      parentCustomerId: grandParent.id, // already a sub-customer
    };

    const childCandidate: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
    };

    const result = validateHierarchyAssignment({
      customer: childCandidate,
      targetParent: parentSubCustomer,
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(result.valid, false);
    assert.match(result.error!, /already a sub-customer.*Only 1-level hierarchy allowed/i);
  });

  it('rejects cross-tenant linking between different businesses', () => {
    const parentInTenantB: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantB,
      parentCustomerId: null,
    };

    const customerInTenantA: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
    };

    const result = validateHierarchyAssignment({
      customer: customerInTenantA,
      targetParent: parentInTenantB,
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(result.valid, false);
    assert.match(result.error!, /same business/i);
  });

  it('rejects converting a customer that already has sub-customers into a child', () => {
    const customerWithChildren: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
      parentCustomerId: null,
    };

    const existingChild: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
      parentCustomerId: customerWithChildren.id,
    };

    const newTargetParent: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
      parentCustomerId: null,
    };

    const result = validateHierarchyAssignment({
      customer: customerWithChildren,
      targetParent: newTargetParent,
      existingSubCustomersOfCustomer: [existingChild],
    });

    assert.equal(result.valid, false);
    assert.match(result.error!, /already has sub-customers/i);
  });

  it('rejects circular 2-step hierarchy assignment (A -> B when B is already child of A)', () => {
    const customerA: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
      parentCustomerId: null,
    };
    const customerB: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId: tenantA,
      parentCustomerId: customerA.id,
    };

    // Trying to set B as parent of A
    const result = validateHierarchyAssignment({
      customer: customerA,
      targetParent: customerB,
      existingSubCustomersOfCustomer: [customerB],
    });

    assert.equal(result.valid, false);
  });
});

describe('Tier 1: F03 — Sub-Customer Creation Logic & Contract Invariants', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  it('validates sub-customer input schema requiring valid businessId and name', () => {
    const parentId = crypto.randomUUID();
    const parsed = CustomerSchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      name: 'Sub Branch 1',
      parentCustomerId: parentId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.parentCustomerId, parentId);
      assert.equal(parsed.data.name, 'Sub Branch 1');
    }
  });

  it('allows sub-customer creation with notes, phone, and address', () => {
    const parsed = CustomerSchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      name: 'Sub Branch 2',
      phone: '+919876543210',
      address: 'Shop #4, Market Yard, Guntur',
      notes: 'Grain trading branch',
      parentCustomerId: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    assert.equal(parsed.success, true);
  });
});
