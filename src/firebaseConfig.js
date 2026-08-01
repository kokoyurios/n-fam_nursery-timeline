import { initializeApp } from "firebase/app";
import { getFirestore, enableIndexedDbPersistence } from "firebase/firestore";

// ▼▼▼ ここをFirebaseコンソールの「プロジェクトの設定 → 全般 → マイアプリ」に
//     表示される設定オブジェクトでそのまま置き換えてください ▼▼▼
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};
// ▲▲▲ ここまで ▲▲▲

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// keep the app usable offline and sync automatically once back online
enableIndexedDbPersistence(db).catch(() => {
  // fails silently if multiple tabs are open or the browser doesn't support it —
  // the app still works, it just won't cache Firestore data for offline use
});
