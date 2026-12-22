// Paste your own Firebase web config here.
//
// Firebase Console → Project settings (gear) → "Your apps" → Web app (</>)
// → "SDK setup and configuration" → Config.
//
// Realtime Database needs `databaseURL`. If it's missing from the snippet,
// copy it from Firebase Console → Realtime Database (the URL at the top), e.g.
// https://your-project-default-rtdb.firebaseio.com
//
// These values are NOT secrets — they ship to the browser by design. Your
// data is protected by the security rules (database.rules.json), not by
// hiding this config.

import type { FirebaseOptions } from "firebase/app";

export const firebaseConfig: FirebaseOptions = {
  apiKey: "PASTE_ME",
  authDomain: "PASTE_ME.firebaseapp.com",
  databaseURL: "https://PASTE_ME-default-rtdb.firebaseio.com",
  projectId: "PASTE_ME",
  storageBucket: "PASTE_ME.appspot.com",
  messagingSenderId: "PASTE_ME",
  appId: "PASTE_ME",
};
