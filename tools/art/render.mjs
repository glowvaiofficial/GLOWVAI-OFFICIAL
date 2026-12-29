// Draws the website artwork: node tools/art/render.mjs <folder with cut.png> [name,name]
// cut.png is the hero painting with its paper taken out. Writes WebP files to public/art.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import sharp from "sharp";
const work = resolve(process.argv[2]), only = process.argv[3]?.split(","), out = resolve("public/art");
mkdirSync(out, { recursive: true });
const uri = async (img) => `data:image/png;base64,${(await img.png().toBuffer()).toString("base64")}`;
const cut = () => sharp(join(work, "cut.png"));
const wash = await uri(cut().extract({ left: 1970, top: 0, width: 640, height: 232 }));
// The face alone: fades out where the paint begins.
const fw = 470, fh = 960;
const fade = Buffer.from(`<svg width="${fw}" height="${fh}"><defs><linearGradient id="g"><stop offset="0.7" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="${fw}" height="${fh}" fill="url(#g)"/></svg>`);
const face = await uri(sharp(await cut().extract({ left: 1440, top: 170, width: fw, height: fh }).composite([{ input: fade, blend: "dest-in" }]).png().toBuffer()));
const src = readFileSync(new URL("./drawings.js", import.meta.url), "utf8");
const names = [...new Set([...src.matchAll(/^ {2}(\w+)\(\) \{$/gm)].map((m) => m[1]).concat([...src.matchAll(/^ART\.(\w+) =/gm)].map((m) => m[1])))].filter((n) => !only || only.includes(n));
const chrome = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
for (const n of names) {
  const html = join(work, `${n}.html`);
  writeFileSync(html, `<meta charset="utf-8"><body><script>let WASH,FACE;</script><script>${src}</script><script>(async()=>{WASH=await load("${wash}");FACE=await load("${face}");const c=ART.${n}();const p=document.createElement("pre");p.id="o";p.textContent=c.toDataURL("image/png");document.body.innerHTML="";document.body.append(p);})();</script>`);
  const dom = execFileSync(chrome, ["--headless=new", "--disable-gpu", `--user-data-dir=${join(work, "chr")}`, "--virtual-time-budget=20000", "--dump-dom", `file:///${html.replace(/\\/g, "/")}`], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).toString();
  const m = dom.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)<\/pre>/);
  if (!m) { console.log("FAILED", n); continue; }
  const info = await sharp(Buffer.from(m[1], "base64")).webp({ quality: 80, alphaQuality: 80, effort: 6 }).toFile(join(out, `${n}.webp`));
  console.log(n, info.width, info.height, Math.round(info.size / 1024) + "KB");
}
