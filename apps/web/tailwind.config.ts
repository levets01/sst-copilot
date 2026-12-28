import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        '2xs': '0 1px 2px 0 rgba(32, 47, 54, 0.04)',
        xs: '0 1px 1px 0 rgba(32, 47, 54, 0.04)',
      },
      transitionTimingFunction: {
        'out-strong': 'cubic-bezier(0.22, 1, 0.36, 1)',
        'in-out-strong': 'cubic-bezier(0.77, 0, 0.175, 1)',
        drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        /* Paleta del panel: azul-grisácea fría */
        paper: {
          50: '#ffffff',
          100: '#f4f8fa',
          200: '#e6eff3',
          300: '#cfe1e8',
        },
        ink: {
          DEFAULT: '#202f36',
          900: '#202f36',
          800: '#2a3b44',
          700: '#344852',
          600: '#446574',
          500: '#527c8e',
          400: '#6f93a2',
          300: '#9ab8c4',
          200: '#b9d1da',
        },
        moss: {
          50: '#eef5f8',
          100: '#dfeef3',
          200: '#c6e0e8',
          300: '#a5cdd9',
          400: '#85b2c1',
          500: '#6798aa',
          600: '#527c8e',
          700: '#446574',
          800: '#344852',
          900: '#202f36',
          950: '#18242a',
        },
        clay: {
          50: '#f4f8fa',
          100: '#e6eff3',
          200: '#cfe1e8',
          300: '#a5cdd9',
          400: '#85b2c1',
          500: '#6798aa',
          600: '#527c8e',
          700: '#446574',
        },
        /* Terracota profunda: único color de alerta crítica */
        danger: {
          50: '#f9eeea',
          100: '#f3ddd6',
          200: '#e5c0b5',
          300: '#d09b8b',
          400: '#b8725d',
          500: '#9c523d',
          600: '#843f2e',
          700: '#6b3325',
        },
        /* Azul grisáceo desaturado para información secundaria */
        mist: {
          50: '#f4f8fa',
          100: '#e6eff3',
          200: '#cfe1e8',
          300: '#a5cdd9',
          400: '#85b2c1',
          500: '#6798aa',
          600: '#527c8e',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [],
};

export default config;
