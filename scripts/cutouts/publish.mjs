// Uploads checked cut-outs (made by cut.py) and links each to its product. Dry run unless --write.
//   node scripts/cutouts/publish.mjs <project> <list.json> <bucket> [--write]
// Credentials: application default, as scripts/catalogue-import/images.mjs.
// list.json: [{ id, file, frm }] where frm is the product picture the cut-out was made from.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import admin from "firebase-admin";

const [projectId, list, bucketName, flag] = process.argv.slice(2);
admin.initializeApp({ projectId, credential: admin.credential.applicationDefault() });
// Only the message: a storage error also carries the request with its access token.
process.on("unhandledRejection", (e) => { console.error("failed:", e?.message); process.exit(1); });
process.on("uncaughtException", (e) => { console.error("failed:", e?.message); process.exit(1); });
const db = admin.firestore();
const bucket = admin.storage().bucket(bucketName);
const rows = JSON.parse(readFileSync(list, "utf8"));
const count = { linked: 0, already: 0, changed: 0 };
for (let i = 0; i < rows.length; i += 20) {
  await Promise.all(rows.slice(i, i + 20).map(async (r) => {
    const bytes = readFileSync(r.file);
    const path = `catalog/cutouts/${r.id}-${createHash("sha1").update(bytes).digest("hex").slice(0, 8)}.webp`;
    const url = `https://storage.googleapis.com/${bucketName}/${path}`;
    const ref = db.collection("products").doc(r.id);
    const d = (await ref.get()).data();
    // The product's picture was changed since: this cut-out is not its picture any more.
    if (!d || d.pictures?.[0]?.trim() !== r.frm) return void count.changed++;
    if (d.cutout?.url === url && d.cutout?.from === r.frm) return void count.already++;
    count.linked++;
    if (flag !== "--write") return;
    await bucket.file(path).save(bytes, { resumable: false, metadata: { contentType: "image/webp", cacheControl: "public, max-age=31536000, immutable" } });
    await ref.update({ cutout: { url, from: r.frm }, updatedAt: new Date().toISOString() });
  }));
}
console.log(flag === "--write" ? "written" : "dry run", count);
