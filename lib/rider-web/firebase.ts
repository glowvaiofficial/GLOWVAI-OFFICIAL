// The Firebase web SDK for the rider pages. Public web config only (NEXT_PUBLIC_FIREBASE_*); no secrets reach the browser.
// The app has its own name so the rider's sign-in never mixes with the vendor page or the shop on this origin.
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";

export const RIDER_APP_NAME = "glowvai-rider-web";

function webConfig() {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || undefined,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || undefined,
  };
}

let cached: { app: FirebaseApp; auth: Auth } | null = null;

export function riderAuth(): Auth {
  if (!cached) {
    const app = getApps().some((a) => a.name === RIDER_APP_NAME) ? getApp(RIDER_APP_NAME) : initializeApp(webConfig(), RIDER_APP_NAME);
    cached = { app, auth: getAuth(app) };
  }
  return cached.auth;
}
