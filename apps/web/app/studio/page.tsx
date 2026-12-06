/**
 * /studio — the QaraamiGenAI Studio (v3): Logic-style panes — Library,
 * tracks area, Inspector, bottom editors — and five modes: Create, Play,
 * Learn, Listen, Record. The transcription score view lives at /studio/score.
 *
 * 2483a2d (SEO) swapped this route to the score shell by mistake, which left
 * the DAW unreachable; the SEO metadata is kept, the DAW restored.
 */

import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DawApp } from '@/components/daw/DawApp';
import { buildBreadcrumbJsonLd, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/studio',
  title: 'Somali Music AI Studio: Kaban (Oud), Durbaan & DAW Online | QaraamiGenAI',
  absoluteTitle: true,
  description:
    'Free online Somali music studio in your browser: play virtual Kaban (Somali oud) and Durbaan grooves locked to Somali pentatonic scales, learn Beerdilaacshe, and record your own takes.',
  keywords: [
    'somali music ai',
    'Somali music studio',
    'Somali DAW',
    'virtual kaban',
    'play Somali oud online',
    'Somali oud online',
    'durbaan online',
    'Kaban online',
    'Muusig Soomaali',
  ],
});

const BREADCRUMB_LD = buildBreadcrumbJsonLd([
  { name: 'QaraamiGenAI', path: '/' },
  { name: 'Somali Music Studio', path: '/studio' },
]);

export default function StudioPage(): React.JSX.Element {
  return (
    // DawApp reads ?project= via useSearchParams — Suspense keeps the shell static.
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_LD) }}
      />
      <Suspense fallback={null}>
        <DawApp />
      </Suspense>
    </>
  );
}
