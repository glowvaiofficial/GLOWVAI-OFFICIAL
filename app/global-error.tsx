"use client";

import React from "react";

// Replaces the root layout, so it carries its own small stylesheet.
const css = `
body{margin:0;min-height:100vh;display:grid;align-items:center;padding:24px;box-sizing:border-box;background:#FAF8F3;color:#0B1530;font:1.0625rem/1.6 system-ui,sans-serif}
main{max-width:560px;margin:0 auto}
h1{margin:0;font:400 clamp(2.4rem,1.6rem + 3vw,3.6rem)/1.08 Georgia,serif}
button{min-height:54px;margin:16px 24px 0 0;padding:0 28px;border:0;border-radius:5px;background:#0050FF;color:#fff;font:inherit;font-weight:500;cursor:pointer}
button:hover{background:#0036B3}
a{color:#0036B3;text-underline-offset:5px}
:focus-visible{outline:3px solid #0050FF;outline-offset:3px}
`;

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong | Glowvai</title>
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <main aria-labelledby="ge-title">
          <h1 id="ge-title">Something went wrong on our side.</h1>
          <p>Please reload the page. If it keeps happening, email support@glowvai.in.</p>
          <button type="button" onClick={() => reset()}>Reload page</button>
          {/* A plain link: the app's own navigation may be what broke. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">Home page</a>
        </main>
      </body>
    </html>
  );
}
