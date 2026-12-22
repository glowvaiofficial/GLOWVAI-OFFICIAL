"use client";

import React from "react";

// Replaces the root layout, so it carries its own small stylesheet.
const css = `
*{box-sizing:border-box}
html,body{margin:0}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#F6F8FC;color:#10182C;font-family:Roboto,system-ui,-apple-system,"Segoe UI",Arial,sans-serif;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:560px;text-align:center}
.rings{position:relative;width:200px;height:200px;margin:0 auto 28px;display:flex;align-items:center;justify-content:center}
.rings i{position:absolute;border-radius:9999px;display:block}
.r1{inset:0;border:1px solid rgba(0,87,251,.1)}
.r2{inset:20px;border:1px solid rgba(0,87,251,.2);background:radial-gradient(circle,rgba(0,87,251,.07),rgba(0,87,251,0) 70%)}
.r3{position:relative!important;width:120px;height:120px;background:#fff;display:flex!important;align-items:center;justify-content:center;font-size:2.4rem;font-weight:600;color:#0057FB;box-shadow:0 0 0 1px rgba(0,87,251,.34),0 0 0 7px rgba(0,87,251,.07),0 16px 34px -14px rgba(0,87,251,.4);animation:b 4.8s cubic-bezier(.22,1,.36,1) infinite}
@keyframes b{0%,100%{box-shadow:0 0 0 1px rgba(0,87,251,.34),0 0 0 5px rgba(0,87,251,.06)}50%{box-shadow:0 0 0 1px rgba(0,87,251,.5),0 0 0 9px rgba(0,87,251,.1)}}
.eyebrow{margin:0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#4b5565}
h1{margin:12px 0 0;font-size:clamp(2rem,1.4rem + 3vw,3rem);line-height:1.05;letter-spacing:-.035em;font-weight:700}
p.body{margin:16px auto 0;max-width:46ch;font-size:1.0625rem;line-height:1.55;color:#4b5565}
.row{margin-top:32px;display:flex;flex-direction:column;gap:12px}
@media(min-width:640px){.row{flex-direction:row;justify-content:center}}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:52px;padding:0 28px;border-radius:9999px;font:inherit;font-size:1.0625rem;font-weight:600;text-decoration:none;cursor:pointer;border:1px solid transparent;transition:background-color .2s cubic-bezier(.22,1,.36,1),border-color .2s}
.btn.p{background:#0057FB;color:#fff}.btn.p:hover{background:#0046CC}
.btn.g{background:rgba(255,255,255,.85);color:#10182C;border-color:rgba(16,24,44,.15)}.btn.g:hover{border-color:#0057FB;color:#0057FB}
.btn:focus-visible,.chips a:focus-visible{outline:3px solid #0057FB;outline-offset:3px}
.chips{list-style:none;margin:28px 0 0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.chips a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:9999px;background:rgba(0,87,251,.07);color:#10182C;font-size:.9375rem;font-weight:500;text-decoration:none}
.chips a:hover{background:rgba(0,87,251,.12)}
@media(prefers-reduced-motion:reduce){.r3{animation:none}.btn{transition:none}}
`;

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong | GLOW VAI</title>
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <main aria-labelledby="ge-title">
          <div className="rings" aria-hidden="true">
            <i className="r1" />
            <i className="r2" />
            <i className="r3">!</i>
          </div>
          <p className="eyebrow">Something went wrong</p>
          <h1 id="ge-title">The site hit a problem.</h1>
          <p className="body">Please reload the page. If it keeps happening, email glowvai.official@gmail.com.</p>
          <div className="row">
            <button type="button" onClick={() => reset()} className="btn p">
              Reload page
            </button>
            <a href="/" className="btn g">
              Home page
            </a>
          </div>
          <ul className="chips">
            <li><a href="/face-analysis">Free face scan</a></li>
            <li><a href="/shop">Shop</a></li>
            <li><a href="/help">Help</a></li>
          </ul>
        </main>
      </body>
    </html>
  );
}
