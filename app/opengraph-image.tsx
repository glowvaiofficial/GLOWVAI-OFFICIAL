import { readFileSync } from "node:fs";
import { join } from "node:path";

export const dynamic = "force-static";
export const alt = "Painting of a woman's face in profile beside the words: Scan your face. Find what suits you. At your door in 30 min.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

// The picture people see when a link is shared: the home painting with the headline.
export default function Image() {
  return new Response(readFileSync(join(process.cwd(), "public/art/social.jpg")), { headers: { "Content-Type": contentType } });
}
