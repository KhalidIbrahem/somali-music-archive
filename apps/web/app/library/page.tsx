/**
 * /library — Maktabadda, the resources shelf (scores, transcriptions, books).
 * The interactive shelf + upload lives in components/library/LibraryShelf.tsx
 * (members only); the public site shows components/library/PublicLibraryShelf.tsx.
 */

import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { LibraryShelf } from '@/components/library/LibraryShelf';
import { PublicLibraryShelf } from '@/components/library/PublicLibraryShelf';
import { flags } from '@/lib/flags';
import { buildBreadcrumbJsonLd, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/library',
  title: 'Somali Music Library: Scores and Songbooks — QaraamiGenAI',
  absoluteTitle: true,
  description:
    'Resources for reading and playing Somali music (Maktabadda Muusiga): the Beerdilaacshe sheet music PDF, MIDI, LilyPond source, and automatic Qaraami transcriptions.',
  keywords: [
    'Somali music library',
    'Somali sheet music PDF',
    'Somali songbook',
    'Beerdilaacshe sheet music',
    'Maktabadda muusiga Soomaaliga',
  ],
});

const BREADCRUMB_LD = buildBreadcrumbJsonLd([
  { name: 'QaraamiGenAI', path: '/' },
  { name: 'Library (Maktabadda)', path: '/library' },
]);

export default function LibraryPage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-bg-primary text-ink-primary">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_LD) }}
      />
      <SiteHeader active="Library" />
      {flags.requireAuth ? <LibraryShelf /> : <PublicLibraryShelf />}
      <SiteFooter />
    </div>
  );
}
