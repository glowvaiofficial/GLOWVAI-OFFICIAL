// The website introduces the brand (owner redesign, 30 Dec 2026): shopping is in the app. Every other page is closed here, in one
// place; next.config.js turns this list into temporary redirects, which run before the middleware, the pages and the files in
// public/. To open a page again, take it off this list. A test checks that each folder in app/ is on exactly one list.
// /shop is not here: middleware.ts decides, because staff preview links from the admin panel still open it.

// Pages about shopping or about things that now happen in the app.
const TO_APP = ["concerns", "face-analysis", "store", "track-order", "referral", "affiliate", "review", "sell"];
// Everything else about the company, and the old web portals of stores and riders (they have their own apps).
const TO_HOME = ["accessibility", "careers", "faq", "journal", "our-story", "press", "site-map", "vendor", "rider"];
// Pages that stay. The apps, the law and Google Play need the help and policy pages; /track is a shared order link; /product is
// the preview of a shared product.
const OPEN = ["about", "how-it-works", "refund-program", "refund-policy", "investors", "partners", "get-app", "track", "product", "privacy", "terms", "returns", "delivery", "contact", "grievance", "delete-account", "unsubscribe", "help", "admin", "admin2006", "api"];
const BY_MIDDLEWARE = ["shop"];

const rule = (destination) => (name) => ({ source: `/${name}/:path*`, destination, permanent: false });

const closedPageRedirects = [
  ...TO_APP.map(rule("/get-app")),
  ...TO_HOME.map(rule("/")),
  { source: "/portal.html", destination: "/get-app", permanent: false },
  // An old product feed for a web shop; its products are not in the shop.
  { source: "/merchant-feed.csv", destination: "/", permanent: false },
];

module.exports = { TO_APP, TO_HOME, OPEN, BY_MIDDLEWARE, closedPageRedirects };
