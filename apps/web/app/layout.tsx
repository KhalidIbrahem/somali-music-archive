/**
 * Root layout (Next.js App Router). Loads the two brand fonts via next/font and
 * exposes them as CSS variables consumed by the Tailwind theme (font-display /
 * font-body). Dark, near-black background is the default surface (§7).
 */

import type { Metadata } from 'next';
import localFont from 'next/font/local';
import Script from 'next/script';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { InAppBrowserBanner } from '@/components/InAppBrowserBanner';
import { SilentModeAudio } from '@/components/SilentModeAudio';
import { PlayerProvider } from '@/components/player/PlayerProvider';
import { PlayerBar } from '@/components/player/PlayerBar';
import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  SITE_URL,
  TWITTER_HANDLE,
  parseGaMeasurementId,
} from '@/lib/seo';
import { THEME_BOOTSTRAP_SCRIPT } from '@/lib/theme';
import './globals.css';

// Fonts are self-hosted (app/fonts, SIL OFL 1.1, latin subset from Google Fonts) so the
// build never depends on fetching fonts.googleapis.com, which failed the 2026-11-10 deploy.
const playfair = localFont({
  src: './fonts/PlayfairDisplay-Variable.woff2',
  weight: '400 700',
  variable: '--font-playfair',
  display: 'swap',
});

const nunito = localFont({
  src: './fonts/Nunito-Variable.woff2',
  weight: '400 700',
  variable: '--font-nunito',
  display: 'swap',
});

// Mono face for numeric readouts only — timecode, BPM, confidence %, Hz (§1).
const plexMono = localFont({
  src: [
    { path: './fonts/IBMPlexMono-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/IBMPlexMono-500.woff2', weight: '500', style: 'normal' },
    { path: './fonts/IBMPlexMono-600.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-plex-mono',
  display: 'swap',
});

const SITE_DESCRIPTION =
  'The world’s first Somali Music AI platform. Generate authentic Somali Qaraami songs, transcribe historical cassette recordings into sheet music, and compose with Kaban and Durbaan online.';

const GOOGLE_VERIFICATION = process.env['NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION']?.trim();
const BING_VERIFICATION = process.env['NEXT_PUBLIC_BING_SITE_VERIFICATION']?.trim();
const GA_MEASUREMENT_ID = parseGaMeasurementId(process.env['NEXT_PUBLIC_GA_MEASUREMENT_ID']);

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} | The First Somali Music AI Platform`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    'somali music ai',
    'Somali Music AI',
    'Somali AI music generator',
    'somali ai music',
    'Somali music generator',
    'Somali music',
    'Somali songs',
    'qaraami',
    'Somali qaraami',
    'Somali oud',
    'Somali oud sheet music',
    'kaban',
    'heello',
    'Radio Hargeisa',
    'Raadiyo Hargeysa',
    'Abdillahi Qarshe',
    'Cabdullaahi Qarshe',
    'Beerdilaacshe',
    'Somali pentatonic scale',
    'Somali music archive',
    'Somali sheet music',
    'Somali music transcription',
    'Muusig Soomaali',
    'Muusig Soomaali AI',
    'Hees Soomaali AI',
    'Heeso Soomaali',
    'Nootada muusiga Soomaaliga',
    'Khalid Ibrahim',
  ],
  authors: [{ name: 'Khalid Ibrahim', url: SITE_URL }],
  creator: 'Khalid Ibrahim',
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: SITE_NAME,
    title: `${SITE_NAME} | The First Somali Music AI Platform`,
    description: SITE_DESCRIPTION,
    locale: 'en_US',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${SITE_NAME} | The First Somali Music AI Platform`,
    description: SITE_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE.url],
    creator: TWITTER_HANDLE,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
  alternates: {
    canonical: SITE_URL,
  },
  ...(GOOGLE_VERIFICATION || BING_VERIFICATION
    ? {
        verification: {
          ...(GOOGLE_VERIFICATION ? { google: GOOGLE_VERIFICATION } : {}),
          ...(BING_VERIFICATION ? { other: { 'msvalidate.01': BING_VERIFICATION } } : {}),
        },
      }
    : {}),
};

/** schema.org data Google reads for the site name, owner, software app, and open datasets. */
const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      alternateName: [
        'Somali Music AI',
        'QaraamiGenAI',
        'QaraamiGen',
        'Somali AI Music Generator',
        'Muusig Soomaali AI',
      ],
      description: SITE_DESCRIPTION,
      inLanguage: ['en', 'so'],
      publisher: { '@id': `${SITE_URL}/#person` },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#software`,
      name: SITE_NAME,
      alternateName: ['Somali Music AI', 'QaraamiGenAI', 'Somali AI Music Generator'],
      url: SITE_URL,
      applicationCategory: 'MultimediaApplication',
      applicationSubCategory: 'Music & Audio AI',
      operatingSystem: 'All modern web browsers',
      inLanguage: ['en', 'so'],
      description:
        'The definitive Somali Music AI platform for generating, transcribing, and composing authentic Somali music, Qaraami, and Kaban (oud) audio.',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      creator: { '@id': `${SITE_URL}/#person` },
    },
    {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: 'Khalid Ibrahim',
      jobTitle: 'AI engineer & Founder',
      url: SITE_URL,
      address: { '@type': 'PostalAddress', addressLocality: 'Minneapolis', addressRegion: 'MN' },
      sameAs: [
        'https://github.com/KhalidIbrahem',
        'https://linkedin.com/in/khalidibrahimabdi1',
        'https://x.com/khalid_ibrahm',
        'https://huggingface.co/khalidibra',
        'https://huggingface.co/spaces/khalidibra/qaraamigen',
      ],
    },
    {
      '@type': 'Dataset',
      '@id': `${SITE_URL}/#dataset-reference`,
      name: 'QaraamiGen Somali Music Reference Dataset',
      description:
        'Open computational ethnomusicology reference dataset for Somali Qaraami music: model-generated audio clips, synthetic pentatonic recordings with ground-truth notes, and a Somali music glossary.',
      url: 'https://huggingface.co/datasets/khalidibra/qaraamigen-somali-music-reference',
      creator: { '@id': `${SITE_URL}/#person` },
      keywords: ['Somali music', 'Qaraami', 'pentatonic scale', 'Kaban', 'oud', 'MIR'],
      isAccessibleForFree: true,
    },
    {
      '@type': 'Dataset',
      '@id': `${SITE_URL}/#dataset-tokens`,
      name: 'QaraamiGen Synthetic Melody Tokens Dataset',
      description:
        '10,000 synthetic pentatonic melodies rendered with EnCodec audio tokens and aligned note labels for Somali music modeling and MIR research.',
      url: 'https://huggingface.co/datasets/khalidibra/qaraamigen-synthetic-melody-tokens',
      creator: { '@id': `${SITE_URL}/#person` },
      keywords: ['EnCodec tokens', 'synthetic melodies', 'pentatonic', 'Somali music AI', 'MIR'],
      isAccessibleForFree: true,
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    // suppressHydrationWarning on <html>: the theme bootstrap sets data-theme
    // before hydration, which the server render cannot know.
    <html
      lang="en"
      className={`${playfair.variable} ${nunito.variable} ${plexMono.variable}`}
      suppressHydrationWarning
    >
      {/* suppressHydrationWarning on <body>: browser extensions (ColorZilla et
          al.) inject attributes like cz-shortcut-listen before React hydrates,
          tripping a false mismatch warning. Scoped to this element only. */}
      <body className="font-body antialiased" suppressHydrationWarning>
        {/* First statement the browser executes inside <body>: resolve the
            theme (stored choice → system preference → dark) before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
        {GA_MEASUREMENT_ID ? (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_MEASUREMENT_ID}');`}
            </Script>
          </>
        ) : null}
        <ThemeProvider>
          <PlayerProvider>
            <InAppBrowserBanner />
            <SilentModeAudio />
            {children}
            <PlayerBar />
          </PlayerProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
