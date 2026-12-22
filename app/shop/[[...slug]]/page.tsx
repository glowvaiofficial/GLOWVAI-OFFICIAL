import type { Metadata } from 'next';
import { preload } from 'react-dom';
import { GlowVaiShop } from '@/glowvai-app/GlowVaiShop';
import { siteConfig } from '@/config/site';
import { adminHeroImage } from '@/lib/shop/heroPreload';
import { AffiliateClickCapture } from '@/components/affiliate/AffiliateClickCapture';
import './web-shop.css';

export const metadata: Metadata = {
  title: 'Shop skincare',
  description: 'Scan your face, get a plain-language skin report, and shop a routine that fits. Fast delivery in Vijayawada.',
  alternates: {
    canonical: `${siteConfig.url}/shop`,
  },
};

// Fonts: the shop uses Roboto, self-hosted by next/font in app/layout.tsx (--font-roboto), through the one token --gv-font in glowvai-app/glowvai.css.

// The shop is one screen at /shop. Any other /shop/<path> is a real 404 instead of a 200 with the home screen.
export const dynamicParams = false;

export function generateStaticParams() {
  return [{ slug: [] }];
}

// Rebuilt at most once a minute, so the banner hint below follows the admin banner without a deploy.
export const revalidate = 60;

// Starts the layout request with the page itself instead of after the app code has loaded and run (the app takes the reply
// from window.__gvLayout, glowvai-app/features/shop/lib/layoutFetch.ts). Same addresses as homeLayoutUrl; any query string
// (preview link, ?device=) is left to the app.
const EARLY_LAYOUT = "(function(){try{if(location.search)return;var u=matchMedia('(min-width:1024px)').matches?'/api/shop/layout?device=desktop':'/api/shop/layout';window.__gvLayout={url:u,p:fetch(u,{credentials:'same-origin'}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}}catch(e){}})();";

export default async function ShopPage() {
  const adminHero = await adminHeroImage();
  // The home banner is the largest thing on the first screen. The app is drawn in the browser, so without this the picture is only
  // requested once the app code has loaded; the hint starts it with the page.
  if (adminHero) preload(adminHero, { as: 'image', fetchPriority: 'high', media: '(max-width: 1023px)' });
  else preload('/glowvai/assets/home/glowvai-shopping-hero-800.webp', { as: 'image', fetchPriority: 'high', imageSrcSet: '/glowvai/assets/home/glowvai-shopping-hero-800.webp 800w, /glowvai/assets/home/glowvai-shopping-hero-1600.webp 1600w', imageSizes: '100vw' });
  return (
    <div style={{ display: 'contents' }}>
      <script dangerouslySetInnerHTML={{ __html: EARLY_LAYOUT }} />
      <AffiliateClickCapture />
      <GlowVaiShop />
    </div>
  );
}
