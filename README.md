# Tally Lake

**Tally Lake** is a production-grade, offline-first digital ledger, parent/sub-customer business account manager, and invoicing engine for Indian micro, small, and medium businesses (MSMEs).

Built specifically for high-reliability mobile usage in field conditions with low/intermittent connectivity, featuring strict double-entry ledger math, immutable audit reversals, bilingual English & Telugu communications, and native UPI payment flows.

---

## 🌟 Key Features

1. **Offline-First Local SQLite Source of Truth**
   - Every write hits the local device SQLite database first with zero network latency.
   - Background sync engine with change-log queue and monotonic cursor synchronization with Cloudflare Workers.
   - Visual sync badge indicator (`Synced`, `Pending`, `Offline`).

2. **Parent & Sub-Customer Account Architecture**
   - Head-office and multi-branch / retail outlet hierarchy (strictly 1 level deep).
   - Consolidated parent dashboard with gross outstanding balances, branch breakdowns, unallocated credits, and net consolidated due.
   - Parent payment recording with flexible allocation modes:
     - **Manual allocation** across branches.
     - **Automated oldest-outstanding-first** allocation.
   - Non-destructive branch re-parenting and independence conversion with complete historical preservation.

3. **Immutable Ledger & Audit Trail**
   - Standard Indian ledger semantics: "YOU GAVE" (Debit / ₹ డెబిట్) and "YOU GOT" (Credit / ₹ క్రెడిట్).
   - Mathematical precision stored in minor units (paise) with 64-bit integer integrity.
   - True immutable accounting: entries cannot be destructively deleted; mistaken entries are cancelled through linked non-destructive reversal entries (`REVERSED`).
   - Running chronological balances computed on-the-fly.

4. **GST & Non-GST Invoicing with Stock Integration**
   - Itemized bill creation with real-time tax calculation (0%, 5%, 12%, 18%, 28%).
   - Automatic deduction from local stock inventory.
   - Native PDF invoice generation (`expo-print`) and instant sharing (`expo-sharing`) via WhatsApp or printer.

5. **Customer Reminders & Payment Collection**
   - Fully bilingual payment reminder templates in **English** and **Telugu (తెలుగు)**.
   - Direct deep-link handoff to WhatsApp (`wa.me`) and SMS (`sms:`), keeping business data private and incurring ₹0 SMS/API costs.
   - Dynamic NPCI UPI QR code generation (`upi://pay`) with merchant VPA, customer reference, and pre-filled amount.

6. **Enterprise Security & Multilingual Support**
   - Device biometric authentication & 4-digit App PIN Lock (`expo-local-authentication` & `expo-secure-store`).
   - Meta WhatsApp Cloud API test-number OTP flow exclusively for owner login/session authentication.
   - Complete in-app English and Telugu language toggle with 13 offline FAQ items.

---

## 🎨 Design System & Color Tokens

Strictly following the 60-30-10 UI rule:

- **60% Dominant (`#FFFFFF`)**: Main screen canvases, customer lists, ledger rows, numeric keypad.
- **30% Secondary (`#F3F4F6` & `#E5E7EB`)**: Consolidated cards, search bars, branch containers, dividers.
- **10% Accent & Semantic**:
  - Brand Primary: `#0052FF`
  - Credit / "You Got": `#008A4B` (Soft: `#E6F4EA`)
  - Debit / "You Gave": `#D92D20` (Soft: `#FEE4E2`)
  - Warning / Sync: `#D97706` (Soft: `#FEF3C7`)

---

## 🏗️ Monorepo Architecture

```
tally-lake/
├── apps/
│   ├── mobile/             # React Native + Expo SDK 52 (Expo Router, expo-sqlite)
│   └── api-worker/         # Cloudflare Worker + Hono API + Hyperdrive Postgres
│
├── packages/
│   ├── config/             # Design tokens, colors, typography, spacing
│   ├── contracts/          # Zod validation schemas & shared TypeScript types
│   ├── core/               # Pure business logic (paise math, hierarchy, allocation, PDF/reminders)
│   └── database/           # Drizzle ORM schema (15 tables), migrations, repositories
│
├── .env.example            # Environment variables blueprint
├── pnpm-workspace.yaml     # Workspace configuration
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js**: v20+ (recommended v22+)
- **pnpm**: v9+ or v10+ (`corepack enable && corepack prepare pnpm@latest --activate`)
- **Expo Go** or **Expo Development Client** on physical Android phone

### 1. Installation

```bash
git clone <repo-url>
cd TallyLake
pnpm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Open `.env` and configure:

```env
# Cloudflare Worker & API
PORT=8787
JWT_SECRET=super_secret_jwt_key_at_least_32_chars

# Database (Neon / PostgreSQL)
DATABASE_URL=postgresql://user:password@ep-sample-pooler.us-east-2.aws.neon.tech/tallylake?sslmode=require

# Meta WhatsApp Cloud API (Used strictly for owner auth OTPs)
META_WA_PHONE_NUMBER_ID=your_meta_phone_number_id
META_WA_ACCESS_TOKEN=your_meta_access_token
META_WA_TEMPLATE_NAME=otp_verification

# Mobile App
EXPO_PUBLIC_API_URL=http://<YOUR_LOCAL_IP>:8787
```

### 3. Generate Database Migrations

Generate PostgreSQL DDL migrations using Drizzle Kit:

```bash
pnpm db:generate
```

---

## 🏃 Running the Application

### Deploy Cloudflare Worker Backend

Deploy the API directly to Cloudflare edge:

```bash
pnpm deploy:worker
```

Live URL: `https://tally-lake-api.krishkarri35.workers.dev`

### Start Cloudflare Worker Locally

```bash
pnpm dev:worker
```

The Hono API will run locally at `http://localhost:8787` (accessible on LAN for physical device).

### Mobile App Development Build (Physical Android Phone)

_Note: Tally Lake uses `expo-dev-client` for reliable Android APK development builds._

#### Step 1: Build the Development APK

Build an installable `.apk` for your Android phone using EAS:

```bash
# EAS Cloud build (provides direct APK download link)
pnpm build:mobile

# Or local build (if local Android SDK is present)
eas build -p android --profile development --local
```

#### Step 2: Install APK on Phone

Download and install the generated `.apk` file onto your physical phone.

#### Step 3: Start Dev Server & Connect

```bash
pnpm dev:mobile
```

1. Connect phone to the same Wi-Fi network as your computer.
2. Open the **Tally Lake** app on your phone.
3. Scan the terminal QR code or select the local development server.

---

## 🧪 Testing & Verification

Run the full TypeScript typecheck across all packages:

```bash
pnpm typecheck
```

Run pure business logic unit tests:

```bash
pnpm test
```

The test suite verifies:

- Currency conversion & paise arithmetic.
- Running balances & non-destructive ledger reversals.
- Strict 1-level parent/sub-customer hierarchy rules.
- Payment allocation algorithms (oldest-first & manual limits).
- Invoice calculations & Telugu/English reminder generation.

---

## 📜 License

Private & Proprietary. All rights reserved.
