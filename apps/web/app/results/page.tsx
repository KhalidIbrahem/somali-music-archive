/**
 * /results — the evaluation summary (portfolio-v1): one figure for the scaling
 * results with 95 % intervals, one table for the transcription pool
 * (components/results/ResultsSummary.tsx).
 */

import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { ResultsSummary } from '@/components/results/ResultsSummary';
import { buildBreadcrumbJsonLd, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/results',
  title: 'Results: Somali Music AI Fine-Tuning & Transcription Evaluation',
  description:
    'Held-out gains of the fine-tuned Somali music models with 95 % intervals, blind listening results, and the Qormada transcription pool summary.',
  keywords: [
    'Somali music AI research',
    'QaraamiGen evaluation',
    'pentatonic conformity score',
    'MIR Somali music',
  ],
});

const BREADCRUMB_LD = buildBreadcrumbJsonLd([
  { name: 'QaraamiGenAI', path: '/' },
  { name: 'Research Results', path: '/results' },
]);

export default function ResultsPage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-bg-primary text-ink-primary">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_LD) }}
      />
      <SiteHeader active="Research" />
      <ResultsSummary />
      <SiteFooter />
    </div>
  );
}
