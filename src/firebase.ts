// Boots Firebase once. host.ts and play.ts import everything Firebase-related
// from here, so the SDK is configured in exactly one place.

import { initializeApp } from "firebase/app";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  type User,
} from "firebase/auth";
import { getDatabase } from "firebase/database";
import { firebaseConfig } from "./firebase-config";

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getDatabase(app);

// Re-export the database functions the game uses, so other modules import
// them from this file rather than reaching into the SDK directly.
export { ref, get, set, update, onValue, serverTimestamp } from "firebase/database";

// Sign in anonymously with LOCAL persistence, so a page refresh keeps the
// same uid → the player keeps their name and score.
export function ensureSignedIn(): Promise<User> {
  return new Promise((resolve, reject) => {
    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        if (user) {
          unsub();
          resolve(user);
        }
      },
      reject
    );
    setPersistence(auth, browserLocalPersistence)
      .then(() => signInAnonymously(auth))
      .catch((err) => {
        unsub();
        reject(err);
      });
  });
}
