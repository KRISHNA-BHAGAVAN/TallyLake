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

// Milestone M7: Suppliers & Dual-Party Ledger Engine Suite
import './supplier-sqlite-storage.test';
import './customer-supplier-conversion.test';
import './m7-adversarial-challenge.test';

// Milestone M8: Customer Profile, Address Form & Conversion Modal Suite
import './m8-address-profile-sqlite.test';
import './customer-profile-and-modal.test';
import './m8-adversarial-challenge.test';

// Milestone M9: Parties View, Dual Navigation & Inside Supplier Screen Suite
import './m9-parties-and-inside-supplier.test';
import './m9-adversarial-challenge.test';

// Milestone M10: Calculator, Entry Details & Transaction Edit Suite
import './m10-calculator-entry-details-edit.test';
import './m10-adversarial-challenger-1.test';
import './m10-adversarial-challenger-2.test';

// Milestone M11: Report Options, PDF Generation & Free SIM SMS Reminders
import './m11-report-pdf-sms.test';
import './m11-adversarial-challenger.test';
import './m11-adversarial-challenger-2.test';

// Milestone M12: Final Verification & Comprehensive E2E Ledger Invariants
import './m12-adversarial-challenger-1.test';
import './m12-adversarial-challenger-2.test';

// Hardware Telephony, Real Multi-SIM Detection & Direct SMS
import './telephony-sim-sms.test';

// Milestone: Public Signup, Verify-OTP & Multi-Business Books Isolation
import './auth-and-multi-business.test';
import './auth-password-otp.test';
import './auth-routes-integration.test';
import './book-profile.test';
import './party-onboarding-validation.test';
import './inventory-core.test';
import './inventory-app.test';
import './inventory-api.test';
