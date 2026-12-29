import { whatsappHref } from "./site";

/**
 * The GlowVai mobile app. Shopping and the skin scan live there, not on the website (owner decisions, 23 and 25 Dec 2026).
 * APP_PUBLIC stays false until the app is public on Google Play: until then the store page answers "not found" to anyone who is
 * not a tester. While it is false, every main button says "Join early access" and opens a WhatsApp chat. On launch day set it to
 * true: every main button then says "Download on Google Play" and opens the store.
 */
export const APP_PUBLIC: boolean = false;
export const PLAY_LISTING_URL = "https://play.google.com/store/apps/details?id=com.glowvai.app";
export const PLAY_STORE_URL: string | null = APP_PUBLIC ? PLAY_LISTING_URL : null;
/** The main button of the website: its text and its link, in this one place. */
export const MAIN_CTA = APP_PUBLIC
  ? { label: "Download on Google Play", href: PLAY_LISTING_URL }
  : { label: "Join early access", href: whatsappHref("Hi Glowvai, I want early access") };
export const APP_CTA_LABEL = MAIN_CTA.label;
/** Where every "get the app" link on the website goes. */
export const GET_APP_HREF = MAIN_CTA.href;
