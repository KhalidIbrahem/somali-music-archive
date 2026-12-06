import type { Metadata } from 'next';

export const SITE_URL = 'https://qaraamigen.com';
export const SITE_NAME = 'Somali Music AI — QaraamiGenAI';
export const TWITTER_HANDLE = '@khalid_ibrahm';

export const DEFAULT_OG_IMAGE = {
  url: '/opengraph-image',
  width: 1200,
  height: 630,
  alt: 'Somali Music AI — QaraamiGenAI Platform',
} as const;

export interface PageSeoInput {
  /** Route path starting with `/` (e.g. `/transcribe`, `/scores/beerdilaacshe`). */
  readonly path: string;
  /** Title string. When `absoluteTitle` is true, bypasses the root layout template. */
  readonly title: string;
  readonly absoluteTitle?: boolean;
  readonly description: string;
  readonly keywords?: readonly string[];
  readonly ogType?: 'website' | 'article';
  readonly image?: {
    readonly url: string;
    readonly width: number;
    readonly height: number;
    readonly alt: string;
  };
  readonly authors?: Metadata['authors'];
  readonly other?: Metadata['other'];
  readonly robots?: Metadata['robots'];
}

/**
 * Builds consistent Next.js page Metadata with canonical URL plus per-page
 * Open Graph and X/Twitter share previews so links shared on WhatsApp, X,
 * Facebook, LinkedIn, and Discord display that page's own title and summary.
 */
export function buildPageMetadata(input: PageSeoInput): Metadata {
  const normalizedPath = input.path === '/' ? '' : input.path;
  const canonicalUrl = `${SITE_URL}${normalizedPath}`;
  const ogTitle = input.absoluteTitle ? input.title : `${input.title} | ${SITE_NAME}`;
  const image = input.image ?? DEFAULT_OG_IMAGE;

  return {
    alternates: { canonical: input.path },
    title: input.absoluteTitle ? { absolute: input.title } : input.title,
    description: input.description,
    ...(input.keywords ? { keywords: [...input.keywords] } : {}),
    ...(input.authors ? { authors: input.authors } : {}),
    ...(input.other ? { other: input.other } : {}),
    ...(input.robots ? { robots: input.robots } : {}),
    openGraph: {
      type: input.ogType ?? 'website',
      url: canonicalUrl,
      siteName: SITE_NAME,
      title: ogTitle,
      description: input.description,
      locale: 'en_US',
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description: input.description,
      images: [image.url],
      creator: TWITTER_HANDLE,
    },
  };
}

export interface BreadcrumbItem {
  readonly name: string;
  /** Route path starting with `/` (e.g. `/`, `/scores`, `/scores/beerdilaacshe`). */
  readonly path: string;
}

/** Builds a Schema.org BreadcrumbList JSON-LD payload for Google search snippets. */
export function buildBreadcrumbJsonLd(items: readonly BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.path === '/' ? SITE_URL : `${SITE_URL}${item.path}`,
    })),
  };
}

const GA4_ID_PATTERN = /^G-[A-Z0-9]{4,20}$/i;

/**
 * Returns a sanitized Google Analytics 4 measurement ID (e.g. `G-XXXXXXXXXX`)
 * when configured via env, or `null` when unset/invalid.
 */
export function parseGaMeasurementId(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return GA4_ID_PATTERN.test(trimmed) ? trimmed.toUpperCase() : null;
}
