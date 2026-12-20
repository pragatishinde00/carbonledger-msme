// Firebase Web app configuration (free Spark plan — Auth + Cloud Firestore ONLY).
// Project: CarbonLedger MSME (carbonledger-msme) | Region: asia-south1 (Mumbai)
// NEVER enable billing, Blaze, Storage, Functions, RTDB, FCM, or Analytics.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAgsmwf96M85fEZjqYGT9-nnDTcvCAc6H4',
  authDomain: 'carbonledger-msme.firebaseapp.com',
  projectId: 'carbonledger-msme',
  storageBucket: 'carbonledger-msme.firebasestorage.app',
  messagingSenderId: '146032822972',
  appId: '1:146032822972:web:59d155719d5eeec2891eb9',
};

export const EMULATOR = {
  enabled: false,
  authUrl: 'http://127.0.0.1:9099',
  firestoreHost: '127.0.0.1',
  firestorePort: 8080,
};

export const isFirebaseConfigured = () =>
  Boolean(FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.startsWith('REPLACE_'));
