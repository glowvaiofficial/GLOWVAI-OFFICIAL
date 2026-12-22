import type { Config } from 'tailwindcss';

const config: Config = {
  future: { hoverOnlyWhenSupported: true },
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#0057FB",
          dark: "#0046CC",
          light: "#3381FF",
        },
        coral: {
          DEFAULT: "#0057FB",
          hover: "#0046CC",
          light: "#3381FF",
        },
        yellow: {
          DEFAULT: '#DCE4F5',
          hover: '#CBD6EE',
        },
        skymist: "#EDF1F8",
        blush: "#F6F8FC",
        mint: "#D9F7EA",
        "mint-scan": "#7CF5C8",
        ink: {
          DEFAULT: "#10182C",
          muted: "#44506B",
          light: "#5D6680",
          subtle: "#F6F8FC",
        },
        paper: {
          DEFAULT: "#F6F8FC",
          deep: "#EDF1F8",
        },
      },
      fontFamily: {
        display: ['var(--font-roboto)', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'Roboto Mono', 'monospace'],
        sans: ['var(--font-roboto)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        '2xl': '10px',
        '3xl': '24px',
        '4xl': '24px',
      },
      boxShadow: {
        "2xs": "0 1px 2px rgba(20,40,110,.06), 0 6px 16px -10px rgba(20,40,110,.14)",
        xs: "0 1px 2px rgba(20,40,110,.06), 0 10px 24px -14px rgba(20,40,110,.16)",
        card: "0 1px 2px rgba(20,40,110,.06), 0 12px 28px -16px rgba(20,40,110,.18)",
        "card-hover": "0 2px 4px rgba(20,40,110,.06), 0 18px 40px -16px rgba(20,40,110,.24)",
        glow: "0 8px 28px rgba(0,87,251,.14)",
        "coral-glow": "0 8px 28px rgba(0,87,251,.14)",
        phone: "0 28px 64px -12px rgba(10,27,77,.28), 0 8px 20px -8px rgba(0,87,251,.18)",
      },
      animation: {
        'float': 'float 6s ease-in-out infinite',
        'float-delayed': 'float 6s ease-in-out 3s infinite',
        'spin-slow': 'spin 20s linear infinite',
        'marquee': 'marquee 25s linear infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px) rotate(0deg)' },
          '50%': { transform: 'translateY(-6px) rotate(0.5deg)' },
        },
        marquee: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
    },
  },
  plugins: [],
};

export default config;
