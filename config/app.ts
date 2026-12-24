/**
 * The GlowVai mobile app. Shopping and the skin scan live there, not on the website (owner decisions, 23 and 25 Dec 2026).
 * APP_PUBLIC stays false until the app is public on Google Play: until then the store page answers "not found" to anyone who is
 * not a tester. While it is false, buttons open /get-app, which says so. On launch day set it to true and every button opens
 * the store.
 */
export const APP_PUBLIC: boolean = false;
export const PLAY_LISTING_URL = "https://play.google.com/store/apps/details?id=com.glowvai.app";
export const PLAY_STORE_URL: string | null = APP_PUBLIC ? PLAY_LISTING_URL : null;
export const APP_CTA_LABEL = APP_PUBLIC ? "Install the app" : "Coming soon on Google Play";
/** Where every "get the app" and "shop" button on the website goes. */
export const GET_APP_HREF = APP_PUBLIC ? PLAY_LISTING_URL : "/get-app";
