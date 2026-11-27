// Firebase setup — configured ONLY through env vars (NEXT_PUBLIC_FIREBASE_*).
// If no config is present the app runs in DEMO / SEED mode (see lib/store.tsx)
// and `firebaseReady` is false. No real credentials are ever committed:
// see .env.example and .gitignore.
//
// Storage is intentionally NOT used: Firebase Storage now requires a Blaze
// billing account, and Harshith has not added billing. Photos stay file-name
// references (photoName / afterPhotoName) until Phase 2 — see README.md.
//
// To go live:
//  1. Create a project at https://console.firebase.google.com
//  2. Enable Authentication (Email/Password) and Firestore (production mode)
//  3. Copy .env.example to .env.local and fill in the web app config
//  4. Run the seed script once: npm run seed:firestore
//  5. Restart `npm run dev`
// Firestore rules for the collections used here are in firestore.rules.

import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const firebaseConfigured = Boolean(config.apiKey && config.projectId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (firebaseConfigured) {
  app = getApps().length ? getApps()[0] : initializeApp(config);
  auth = getAuth(app);
  db = getFirestore(app);
}

export { app, auth, db };
export const firebaseReady = firebaseConfigured;
