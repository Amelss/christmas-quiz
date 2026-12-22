// Firebase web config.
//
// These values are not a true secret — a client app ships them to the browser,
// so they are visible in the built bundle and safe to commit. Your Realtime
// Database security rules (database.rules.json) are what protect your data.
//
// databaseURL must match your database's region. If it is not in the default
// US region the URL ends in .<region>.firebasedatabase.app (copy it from the
// top of the Realtime Database page in the Firebase console).

import type { FirebaseOptions } from "firebase/app";

export const firebaseConfig: FirebaseOptions = {
  "apiKey": "AIzaSyB6pyJbWffamGTA86E1ej5MGBK8hdfS9xA",
  "authDomain": "christmas-quiz-42780.firebaseapp.com",
  "databaseURL": "https://christmas-quiz-42780-default-rtdb.europe-west1.firebasedatabase.app",
  "projectId": "christmas-quiz-42780",
  "storageBucket": "christmas-quiz-42780.firebasestorage.app",
  "messagingSenderId": "240852189141",
  "appId": "1:240852189141:web:5ad304cc72edb8375f875c"
};
