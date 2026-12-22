/**
 * The GlowVai mobile app. The skin scan lives there, not on the website (owner decision, 23 Dec 2026).
 * PLAY_STORE_URL stays null until the app is public on Google Play: a public link gives 404 during closed testing.
 * On launch day set it to "https://play.google.com/store/apps/details?id=com.glowvai.app" and every button changes from
 * "Coming soon on Google Play" to an install link.
 */
export const PLAY_STORE_URL: string | null = null;
export const APP_CTA_LABEL = PLAY_STORE_URL ? "Install the app" : "Coming soon on Google Play";
