# CarbonLedger MSME

**Zero-friction Scope 1/2/3 carbon accounting, evidence audit trail, and Capex-ROI engine for Indian MSME suppliers.**

Think *"ClearTax for factory carbon & energy savings"*. Drop in electricity bills, fuel receipts, and Tally/GST purchase files — everything is parsed **inside your browser** with no paid APIs and no raw file uploads.

- **Live Web App:** https://carbonledger.web.app
- **Public Passport Verifier:** https://carbonledger.web.app/verify.html
- **Cost to run:** **₹0** (plain static HTML5/CSS3/JS ES modules + Firebase Spark free plan)

Two outcomes in under 60 seconds:
1. **Buyer Passport** — a self-declared, evidence-linked disclosure (PDF + JSON + QR verify page + evidence ZIP) aligned to **SEBI BRSR Core value-chain** reporting fields.
2. **Rupee-by-rupee Upgrade Plan** — detects power-factor penalties, DG overuse, ToD exposure, and solar/VFD/LED/compressor opportunities, ranked by NPV and payback without double counting.

---

## Live Accounts (All 4 Roles)

Open **https://carbonledger.web.app/app/#/login** and sign in with any of these pre-verified accounts:

| Role | Name | Email | Password | Lands on |
|---|---|---|---|---|
| **MSME Owner** | Rajesh Kulkarni | `owner@carbonledger.app` | `Owner@2026` | **Home** · *Sahyadri Precision Components Pvt Ltd* |
| **Accountant** | Meera Deshpande | `accountant@carbonledger.app` | `Account@2026` | **Home** · *Sahyadri Precision Components Pvt Ltd* |
| **Buyer (Tier-1)** | Arvind Menon | `buyer@carbonledger.app` | `Buyer@2026` | **My Suppliers** · *Vistara Automotive Systems Ltd* |
| **Admin** | Sanjay Iyer | `admin@carbonledger.app` | `Admin@2026` | **Admin Panel** |

> You can also register your own brand-new account directly on the site (Email/Password + email verification).

### Offline Local Mode (No Internet / Instant Sample Data)
Run locally and open `http://localhost:5173/app/?backend=local&dev=1#/login` to switch to the built-in IndexedDB adapter with a **Quick login** panel and a **1-click sample loader** (12 months of bills, diesel receipts, and a Tally purchase CSV). See [docs/ACCOUNTS.md](docs/ACCOUNTS.md).

---

## How Anyone Can Download & Run Locally

**No build step, no Python, no paid API keys required.** Cloning or downloading this repo gives you a complete runnable app immediately (it connects to the Firebase Web config in `js/firebase-config.js`, protected by `firestore.rules` and Authentication; or switch to offline mode with `?backend=local`).

### Option 1: Windows (One-click)
1. Click **Code → Download ZIP** and extract (or `git clone`).
2. Double-click **`start.bat`** — starts a local static server on `http://localhost:5173/` and opens your browser.

### Option 2: Terminal (Windows / macOS / Linux)
```bash
git clone https://github.com/GovradhaneHemant/CarbonLedger-MSME.git
cd CarbonLedger-MSME
node tools/server.mjs 5173
```
Then open `http://localhost:5173/`.

### Option 3: Connect Your Own Free Firebase Project (Spark Plan)
1. Create a free Firebase project (Spark plan — **no billing**).
2. Enable **Authentication → Email/Password** and **Cloud Firestore** (Native mode).
3. Update `js/firebase-config.js` with your Web app's Firebase config.
4. Deploy rules & indexes:
   ```bash
   firebase deploy --only firestore
   ```
5. Full click-by-click instructions are in [docs/SETUP.md](docs/SETUP.md).

---

## Key Features

- **100% Free & Offline-Capable Libraries**: Plain HTML5 + CSS3 + vanilla ES modules. All vendor libraries live locally in `/vendor` (`pdf.js`, `Tesseract.js` English + Hindi, `PapaParse`, `SheetJS`, `Chart.js`, `jsPDF` + `autotable`, `qrcode`, `JSZip`, `Inter`, `Noto Devanagari`).
- **Privacy by Design**: Uploaded bills, receipts, and CSVs are read inside the browser and **never uploaded**. Cloud Firestore stores only extracted numbers, metadata, and SHA-256 evidence hashes.
- **India-Specific Bill Intelligence**: Carbon uses **active kWh only — never kVAh**. Low power factor (`< 0.95`) is flagged separately as a reactive-power penalty risk. Supports MSEDCL (including Marathi OCR with Devanagari digit conversion & reading-row self-check), BESCOM, TANGEDCO/TNPDCL, TPDDL/BSES, UPPCL, PSPCL, GUVNL, plus a generic fallback.
- **Deterministic Carbon Engine (No AI Math)**: Pure unit-tested functions in `js/core/` using versioned emission factors (`CEA v22.0` grid `0.675 kgCO₂e/kWh`, IPCC 2006 fuels, approximate material/spend factors) with Indian FY (Apr–Mar) pro-rating and **"show your math"** drill-down.
- **ROI Decarbonization Simulator**: APFC sizing, rooftop solar (capex vs RESCO/PPA), VFDs, IE3/IE4 motors, LEDs, compressed-air leak fixing, DG shift, ToD shift, NPV, IRR, simple payback, Marginal Abatement Cost (MAC) chart, sequential no-double-count evaluation, and indicative **Green-Loan Readiness Score** with bank summary PDF.
- **Tamper-Evident Buyer Passport & Public Verify Page**: Unguessable ID, canonical JSON integrity hash, QR code, evidence ZIP, and `verify.html?id=...` where auditors drop original files to re-hash locally (`MATCH` / `NO MATCH`).
- **All 4 Roles + Persistent Security**:
  - **Owner** — full control, team & buyer invite codes (with Revoke), company settings.
  - **Accountant** — joins via one-time team invite code, uploads/edits/creates passports, read-only settings.
  - **Buyer** — links/unlinks suppliers by invite code, views shared passports, downloads CSV/JSON.
  - **Admin** — bypasses onboarding, manages emission factors, benchmarks, HSN map, users, and companies.
  - **15-minute persistent inactivity auto-logout** (survives closing Chrome or powering off the PC) with a 1-minute amber warning.
- **Languages**: English, **हिन्दी (Hindi)**, and **मराठी (Marathi)** UI (`i18n/`).
- **Responsive Light-Only UI**: Clean fintech-grade light theme with full-screen split auth layout across phones, tablets, laptops, and ultra-wide monitors.

---

## Architecture (Zero Paid APIs)

```text
Browser (static HTML/CSS/JS ES modules — files never leave the device)
│
├── index.html              Landing page
├── verify.html             Public evidence verifier (re-hashes files in-browser)
├── app/index.html          Main SPA shell (hash router, auth & session guard)
│
├── js/core/                Pure calculation engine (zero DOM / storage / AI)
│   ├── units.js            Indian FY, date pro-rating, unit & ₹ formatting
│   ├── emissions.js        Scope 1/2/3, kWh-not-kVAh rule, data quality
│   ├── finance.js          NPV, IRR, payback, MAC
│   ├── detectors.js        Low PF, APFC kVAR, DG cost, ToD, contract demand, solar
│   ├── upgrades.js         Sequential savings (no double counting), ranking
│   ├── loanScore.js        Green-Loan Readiness Score (0–100)
│   ├── benchmark.js        Peer percentile & size bands
│   ├── csv.js              Column detection, HSN mapping, Indian dates/numbers
│   ├── passport.js         Canonical payload, integrity hash, evidence matching
│   └── session.js          15-min persistent inactivity timeout math
│
├── js/parsers/             In-browser extraction (pdf.js + Tesseract.js Web Worker)
│   ├── extract.js          SHA-256, PDF text/OCR, integer upscale, hybrid eng/hin pass
│   ├── electricity.js      MSEDCL (incl. Marathi), BESCOM, TANGEDCO, TPDDL, UPPCL, generic
│   ├── fuel.js             Diesel, petrol, LPG, PNG, coal, furnace oil
│   └── samples.js          Deterministic FY 2025–26 Pune MSME sample generator
│
├── js/data/                Single repository interface (swap adapter with 1 flag)
│   ├── repository.js       Unified API for auth, companies, records, passports, admin
│   ├── firebaseAdapter.js  Cloud Firestore + Auth (free Spark plan, offline persistence)
│   ├── localAdapter.js     Offline IndexedDB + localStorage + PBKDF2 Web Crypto
│   ├── migrate.js          One-click local -> cloud migration helper
│   ├── emission_factors.json  Versioned factors + citations (CEA v22.0 default)
│   ├── hsn_map.json        HSN/SAC prefix -> material category map
│   └── assumptions.json    Editable ROI & upgrade assumptions
│
├── firestore.rules         Role-based security rules (verified email, append-only editLog)
├── firestore.indexes.json  Collection-group indexes for buyer links & shared passports
└── vendor/                 Offline-bundled open-source libraries (+ licenses)
```

> **About APIs & Security:** There is **no separate paid backend API**. The `apiKey` in `js/firebase-config.js` is Firebase's standard public Web SDK identifier — access to all data is enforced server-side by **`firestore.rules`** and **Firebase Authentication**.

---

## Run Tests

```bash
npm install
npm test                  # 38 unit tests (core engine, parsers, i18n, session)
npm run test:rules        # 11 Firestore security-rules tests (emulator)
npx playwright test       # End-to-end tests across Chromium, Firefox, WebKit
```

---

## Documentation
- [METHODOLOGY.md](docs/METHODOLOGY.md) — every formula, emission factor, ROI assumption, limitations
- [SETUP.md](docs/SETUP.md) — Firebase Spark setup & admin role instructions
- [DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) — 3-minute walkthrough for judges/buyers
- [TESTING.md](docs/TESTING.md) — unit, E2E, responsive, and Lighthouse verification log
- [ACCOUNTS.md](docs/ACCOUNTS.md) — offline local demo logins (`?backend=local`)

> **Disclaimer:** The Buyer Passport is a self-declared, evidence-linked disclosure aligned to BRSR Core value-chain reporting fields — not government certification or third-party verification. The Green-Loan Readiness Score is an indicative self-assessment, not a credit rating.
