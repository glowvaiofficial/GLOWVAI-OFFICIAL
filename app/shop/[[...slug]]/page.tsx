import type { Metadata } from 'next';
import { preload } from 'react-dom';
import { GlowVaiShop } from '@/glowvai-app/GlowVaiShop';
import { siteConfig } from '@/config/site';
import { AffiliateClickCapture } from '@/components/affiliate/AffiliateClickCapture';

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

export default function ShopPage() {
  // The home banner is the largest thing on the first screen. The app is drawn in the browser, so without this the picture is only
  // requested once the app code has loaded; the hint starts it with the page.
  preload('/glowvai/assets/home/glowvai-shopping-hero-800.webp', { as: 'image', fetchPriority: 'high', imageSrcSet: '/glowvai/assets/home/glowvai-shopping-hero-800.webp 800w, /glowvai/assets/home/glowvai-shopping-hero-1600.webp 1600w', imageSizes: '100vw' });
  return (
    <div style={{ display: 'contents' }}>
      <AffiliateClickCapture />
      <GlowVaiShop />
    </div>
  );
}
