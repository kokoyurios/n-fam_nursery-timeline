import { initializeApp } from "firebase/app";
import { getFirestore, enableIndexedDbPersistence } from "firebase/firestore";

// ▼▼▼ ここをFirebaseコンソールの「プロジェクトの設定 → 全般 → マイアプリ」に
//     表示される設定オブジェクトでそのまま置き換えてください ▼▼▼
const firebaseConfig = {
  apiKey: "AIzaSyBbGHjfF8Bf5nPgHDy7Hy0zKeArPCTeNgI",
  authDomain: "nursery-timeline.firebaseapp.com",
  projectId: "nursery-timeline",
  storageBucket: "nursery-timeline.firebasestorage.app",
  messagingSenderId: "522352521615",
  appId: "1:522352521615:web:8f327b90862d15ab4b1bfa",
};
// ▲▲▲ ここまで ▲▲▲

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// keep the app usable offline and sync automatically once back online
enableIndexedDbPersistence(db).catch(() => {
  // fails silently if multiple tabs are open or the browser doesn't support it —
  // the app still works, it just won't cache Firestore data for offline use
});
