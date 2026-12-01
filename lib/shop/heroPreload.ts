import "server-only";
import { db } from "./server";
import { chooseLayoutSource, readHeroOverride } from "./homeLayout";
import { externalizeImages } from "./layoutImages";

// The address of the picture the admin set for the home banner, as the layout reply carries it (a short
// /api/shop/layout-image/<id> address for a stored picture, or the https address). null when none is set or the database
// cannot be read (a build without credentials): the page then keeps its built-in banner hint.
export async function adminHeroImage(): Promise<string | null> {
  try {
    const snap = await db().collection("siteContent").doc("homeLayout").get();
    const data = snap.exists ? snap.data() : undefined;
    const hero = readHeroOverride(chooseLayoutSource(data, "mobile", false).source);
    if (!hero?.image) return null;
    const image = externalizeImages({ image: hero.image }).image;
    return image.startsWith("/") || image.startsWith("https://") ? image : null;
  } catch {
    return null;
  }
}
