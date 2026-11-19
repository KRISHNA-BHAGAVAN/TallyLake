/**
 * TallyLake Comprehensive E2E Test Suite Index
 * Imports all 4 Tiers of tests across 26 features
 */

// Tier 1: Core Feature Coverage
import './ui-design-safe-area.test';
import './contacts-and-validation.test';
import './customer-hierarchy.test';
import './ledger-isolation-balances.test';
import './payment-allocation.test';
import './customer-conversion.test';
import './offline-bookkeeping.test';
import './offline-sqlite-db.test';

// Tier 2: Boundary & Corner Cases
import './tier2-boundary-corner.test';

// Tier 3: Cross-Feature Combinations
import './tier3-cross-feature.test';

// Tier 4: Real-World Business Pilot Workflows
import './tier4-real-world-scenarios.test';

// Empirical Challenge: M2 Adversarial Stress Suite
import './m2-adversarial-stress.test';
import './m2-adversarial-challenge.test';

// Empirical Challenge: M3 Adversarial Challenge Suite
import './m3-adversarial-challenge.test';
import './m3-adversarial-stress.test';

// Empirical Challenge: M4 Adversarial Challenge Suite
import './m4-adversarial-challenge.test';
import './m4-adversarial-forms.test';

// Empirical Challenge: M5 Hierarchy, Payment Allocation UI & Offline Bookkeeping Screens
import './m5-offline-bookkeeping-screens.test';
import './m5-adversarial-challenge.test';
import './m5-adversarial-stress.test';

// Tier 5: Adversarial Coverage Hardening (Core Domain & SQLite Data Layer)
import './tier5-adversarial-core-db.test';

// Tier 5: Adversarial Coverage Hardening (UI Screens, Components, Services & Validation)
import './tier5-adversarial-ui-services.test';

// Cloudflare R2 Object Storage & Offline Attachments Suite
import './r2-attachments-storage.test';
