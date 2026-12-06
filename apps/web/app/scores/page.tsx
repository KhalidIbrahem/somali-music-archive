/**
 * /scores — the transcription showcase (portfolio-v1): three automatic scores
 * beside playback of their own notes, PCS, and the tuning findings in plain
 * words. No recording is served (components/scores/ScoreShowcase.tsx).
 */

import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { ScoreShowcase } from '@/components/scores/ScoreShowcase';
import { buildBreadcrumbJsonLd, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/scores',
  title: 'Somali Qaraami Sheet Music & Automatic Scores',
  description:
    'Automatic transcriptions of Somali Qaraami recordings with browser playback, pentatonic conformity scores (PCS), and measured Kaban tuning findings.',
  keywords: [
    'Somali sheet music',
    'Somali Qaraami scores',
    'Somali oud notation',
    'pentatonic transcription',
    'Nootada qaraamiga',
  ],
});

const BREADCRUMB_LD = buildBreadcrumbJsonLd([
  { name: 'QaraamiGenAI', path: '/' },
  { name: 'Scores', path: '/scores' },
]);

export default function ScoresPage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-bg-primary text-ink-primary">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_LD) }}
      />
      <SiteHeader active="Transcribe" />
      <ScoreShowcase />
      <SiteFooter />
    </div>
  );
}
