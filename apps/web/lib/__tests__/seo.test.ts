import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  SITE_URL,
  buildBreadcrumbJsonLd,
  buildPageMetadata,
  parseGaMeasurementId,
} from '@/lib/seo';
import { proxy } from '@/proxy';

describe('lib/seo', () => {
  it('builds canonical, OpenGraph, and Twitter metadata for subpages', () => {
    const meta = buildPageMetadata({
      path: '/scores/beerdilaacshe',
      title: 'Beerdilaacshe Sheet Music',
      description: 'Qaraami sheet music by Abdillahi Qarshe.',
      ogType: 'article',
      keywords: ['Beerdilaacshe', 'Abdillahi Qarshe'],
    });

    expect(meta.alternates?.canonical).toBe('/scores/beerdilaacshe');
    expect(meta.title).toBe('Beerdilaacshe Sheet Music');
    expect(meta.openGraph).toMatchObject({
      type: 'article',
      url: `${SITE_URL}/scores/beerdilaacshe`,
      siteName: SITE_NAME,
      title: `Beerdilaacshe Sheet Music | ${SITE_NAME}`,
      description: 'Qaraami sheet music by Abdillahi Qarshe.',
      images: [DEFAULT_OG_IMAGE],
    });
    expect(meta.twitter).toMatchObject({
      card: 'summary_large_image',
      title: `Beerdilaacshe Sheet Music | ${SITE_NAME}`,
      description: 'Qaraami sheet music by Abdillahi Qarshe.',
      images: [DEFAULT_OG_IMAGE.url],
    });
  });

  it('keeps absolute titles intact for og and twitter previews', () => {
    const meta = buildPageMetadata({
      path: '/',
      title: 'Somali Music AI — QaraamiGenAI',
      absoluteTitle: true,
      description: 'Somali Music AI platform.',
    });

    expect(meta.title).toEqual({ absolute: 'Somali Music AI — QaraamiGenAI' });
    expect(meta.openGraph?.url).toBe(SITE_URL);
    expect(meta.openGraph?.title).toBe('Somali Music AI — QaraamiGenAI');
  });

  it('builds valid Schema.org BreadcrumbList JSON-LD', () => {
    const ld = buildBreadcrumbJsonLd([
      { name: 'QaraamiGenAI', path: '/' },
      { name: 'Scores', path: '/scores' },
      { name: 'Beerdilaacshe', path: '/scores/beerdilaacshe' },
    ]);

    expect(ld['@type']).toBe('BreadcrumbList');
    expect(ld['itemListElement']).toEqual([
      { '@type': 'ListItem', position: 1, name: 'QaraamiGenAI', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Scores', item: `${SITE_URL}/scores` },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Beerdilaacshe',
        item: `${SITE_URL}/scores/beerdilaacshe`,
      },
    ]);
  });

  it('validates GA4 measurement IDs strictly', () => {
    expect(parseGaMeasurementId('g-abc1234567')).toBe('G-ABC1234567');
    expect(parseGaMeasurementId('  G-9XYZ1234  ')).toBe('G-9XYZ1234');
    expect(parseGaMeasurementId('')).toBeNull();
    expect(parseGaMeasurementId(undefined)).toBeNull();
    expect(parseGaMeasurementId("G-1234');alert(1);//")).toBeNull();
    expect(parseGaMeasurementId('UA-12345-1')).toBeNull();
  });
});

describe('proxy SEO host canonicalization', () => {
  it('308-redirects default Vercel production alias GET requests to qaraamigen.com', () => {
    const req = new NextRequest('https://somali-music-archive.vercel.app/transcribe?tab=sample', {
      headers: { host: 'somali-music-archive.vercel.app' },
    });
    const res = proxy(req);
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://qaraamigen.com/transcribe?tab=sample');
  });

  it('does not redirect API POST requests on vercel.app and marks them noindex', () => {
    const req = new NextRequest('https://somali-music-archive.vercel.app/api/study', {
      method: 'POST',
      headers: { host: 'somali-music-archive.vercel.app' },
    });
    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('marks preview *.vercel.app hosts noindex without redirecting', () => {
    const req = new NextRequest('https://somali-music-archive-git-seo-boost.vercel.app/studio', {
      headers: { host: 'somali-music-archive-git-seo-boost.vercel.app' },
    });
    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('leaves canonical qaraamigen.com requests indexable without redirect', () => {
    const req = new NextRequest('https://qaraamigen.com/scores/beerdilaacshe', {
      headers: { host: 'qaraamigen.com' },
    });
    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBeNull();
  });
});
