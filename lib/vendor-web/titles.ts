// One browser-tab title per vendor screen ("Orders | GlowVai store"). Pure: the shell looks the path up.

const TITLES: [RegExp, string][] = [
  [/^\/vendor\/sign-in$/, "Sign in"],
  [/^\/vendor\/create-account$/, "Create account"],
  [/^\/vendor\/verify-email$/, "Verify your email"],
  [/^\/vendor\/forgot-password$/, "Reset password"],
  [/^\/vendor\/onboarding$/, "Set up your store"],
  [/^\/vendor\/status$/, "Store status"],
  [/^\/vendor\/home$/, "Home"],
  [/^\/vendor$/, "Home"],
  [/^\/vendor\/orders\/ready$/, "Ready for pickup"],
  [/^\/vendor\/orders\/[^/]+\/pack$/, "Pack order"],
  [/^\/vendor\/orders\/[^/]+$/, "Order"],
  [/^\/vendor\/orders$/, "Orders"],
  [/^\/vendor\/notifications$/, "Notifications"],
  [/^\/vendor\/inventory\/add$/, "Add from catalogue"],
  [/^\/vendor\/inventory$/, "Inventory"],
  [/^\/vendor\/product-requests$/, "Product requests"],
  [/^\/vendor\/earnings\/tax-documents$/, "Tax documents"],
  [/^\/vendor\/earnings$/, "Earnings"],
  [/^\/vendor\/payouts$/, "Settlements"],
  [/^\/vendor\/analytics$/, "Analytics"],
  [/^\/vendor\/profile\/bank$/, "Bank account"],
  [/^\/vendor\/profile\/compliance$/, "Verification"],
  [/^\/vendor\/profile$/, "Profile"],
  [/^\/vendor\/security$/, "Sign-in and security"],
  [/^\/vendor\/support$/, "Help and support"],
  [/^\/vendor\/later\/[^/]+$/, "Coming later"],
];

export const TITLE_SUFFIX = "GlowVai store";

/** The tab title for a path, for example "Orders | GlowVai store". Unknown paths get the bare suffix. */
export function vendorTitle(pathname: string | null | undefined): string {
  const p = (pathname ?? "").replace(/\/$/, "") || "/";
  const hit = TITLES.find(([re]) => re.test(p));
  return hit ? `${hit[1]} | ${TITLE_SUFFIX}` : TITLE_SUFFIX;
}
