# Firebase Setup & Phase 2 Operations (`carbonledger-msme`)

CarbonLedger MSME is connected to a **free Spark-plan** Firebase project using **only Firebase Authentication (Email/Password)** and **Cloud Firestore**.
No billing, Blaze upgrade, Storage, Functions, Realtime Database, FCM, or Analytics are enabled.

---

## Project Details
- **Project Name:** CarbonLedger MSME
- **Project ID:** `carbonledger-msme`
- **Google Account:** `carbonledger.app@gmail.com`
- **Firestore Database:** `(default)` Standard / Native edition, region **`asia-south1` (Mumbai)**
- **Auth Provider:** Email/Password (Email link disabled)
- **Authorized Domains:** `localhost`, `carbonledger-msme.firebaseapp.com`, `carbonledger-msme.web.app`, `carbonledger.web.app`
- **Hosting URLs:**
  - **Primary (easy, no dash):** `https://carbonledger.web.app` (also `https://carbonledger.firebaseapp.com`)
  - **Default site:** `https://carbonledger-msme.web.app` (also `https://carbonledger-msme.firebaseapp.com`)
- **Config File:** [`js/firebase-config.js`](../js/firebase-config.js), [`.firebaserc`](../.firebaserc), and [`firebase.json`](../firebase.json)

---

## Switching Between Cloud (Firebase) and Offline Demo Mode
- **Default (when `firebase-config.js` is populated):** uses **Firebase** (`FirebaseAdapter`).
- **Offline Demo Mode:** open `http://localhost:5173/app/?backend=local#/login` (or click **Try the sample company** on the landing page) to use `LocalAdapter` (IndexedDB + Quick login accounts).
- **Local Emulator Mode:** open `http://localhost:5173/app/?emulator=1#/login` while running:
  ```powershell
  firebase emulators:start --project carbonledger-msme --only auth,firestore
  ```

---

## Setting the Admin Role (One-Time Manual Step)
To protect the app, users can **never** self-assign `role: "admin"`.
1. Register your admin email inside the app (`http://localhost:5173/app/#/register`) and verify the email link.
2. Open **Firebase Console → Firestore Database → `users` → `<your-uid>`**.
3. Change `role` from `"owner"` to `"admin"` and save.
4. Sign out and sign back in — you now see the **Admin Panel** (emission factors, benchmarks, HSN map, users).

---

## Migrating Existing Phase 1 Local Data to Firestore
1. Sign in to the live Firebase mode and complete company onboarding.
2. Go to **Company Settings → Data → Import local data to cloud**.
3. All local IndexedDB documents (hashes only), electricity/fuel/purchase records, upgrades, and passports are copied in batched writes (`≤ 400` per batch).

---

## Deploying Hosting, Rules & Indexes via CLI
Run once to add `carbonledger.app@gmail.com` to Firebase CLI on this PC, then deploy:
```powershell
firebase login:add          # sign in with carbonledger.app@gmail.com in your browser
firebase deploy --only hosting --project carbonledger-msme
```
*(Or deploy everything together: `firebase deploy --only hosting,firestore --project carbonledger-msme`.)*

If `rescuelink.india@gmail.com` is still your default CLI account, switch once with:
```powershell
firebase login:use carbonledger.app@gmail.com
```

## Running Security Rules Tests (Free Emulator)
```powershell
firebase emulators:exec --project carbonledger-msme --only firestore "node --test tests/firestore-rules.test.mjs"
```

---

## Spark Free-Tier Daily Usage Estimate
Spark limits: **50,000 reads/day**, **20,000 writes/day**, **1 GiB storage**.

| Activity (1 active MSME) | Reads | Writes |
|---|---:|---:|
| Sign in + load dashboard (with offline cache) | ~5–15 | 1 (`results/{fy}`) |
| Upload 1 bill + edit log | ~2 | 3 (`documents`, `electricity`, `editLog`) |
| Import 200-row Tally CSV (batched) | ~1 | 201 |
| Generate Buyer Passport | ~3 | 2 (`passports`, `passports_public`) |
| Public `verify.html?id=...` check | 1 | 0 |

With offline persistence (`persistentLocalCache`), annual aggregates, batched writes, and pagination limits, the free Spark plan comfortably supports **hundreds of MSMEs and thousands of passport verifications per day** at **₹0/month**.
