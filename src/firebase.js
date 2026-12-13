import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyCmJe0jOBaAUD0xoJFilXcDGVCW9mi81WA",
  authDomain: "bebs-cine-family.firebaseapp.com",
  projectId: "bebs-cine-family",
  storageBucket: "bebs-cine-family.firebasestorage.app",
  messagingSenderId: "140246230727",
  appId: "1:140246230727:web:4cdd519785f2e672c5c0e2"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const appId = typeof __app_id !== 'undefined' ? __app_id : 'bebs-family-v1';
