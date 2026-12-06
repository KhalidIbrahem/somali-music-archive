/**
 * /transcribe — Qormada, audio to sheet music (server shell).
 * The interactive studio lives in components/transcribe/TranscribeStudio.tsx.
 * With NEXT_PUBLIC_AI_SERVICE_MODE=off (no service attached, the public site)
 * the page shows scores rendered ahead of time (TranscribeExamples.tsx).
 */

import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { TranscribeExamples } from '@/components/transcribe/TranscribeExamples';
import { TranscribeStudio } from '@/components/transcribe/TranscribeStudio';
import { flags } from '@/lib/flags';
import { buildBreadcrumbJsonLd, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/transcribe',
  title: 'Somali Music AI Transcription — Convert Somali Audio to Sheet Music | QaraamiGenAI',
  absoluteTitle: true,
  description:
    'Free browser-based Somali music transcription (Qormada): upload or record Somali oud (Kaban) and vocals to generate pentatonic sheet music, PDF, MIDI, and MusicXML.',
  keywords: [
    'somali music ai',
    'Somali music transcription',
    'Somali sheet music',
    'Somali music notes',
    'Somali oud sheet music',
    'transcribe Somali music',
    'Nootada muusiga Soomaaliga',
    'Qormada',
  ],
});

const BREADCRUMB_LD = buildBreadcrumbJsonLd([
  { name: 'QaraamiGenAI', path: '/' },
  { name: 'Transcribe (Qormada)', path: '/transcribe' },
]);

export default function TranscribePage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-bg-primary text-ink-primary">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_LD) }}
      />
      <SiteHeader active="Transcribe" />
      {flags.aiServiceMode === 'off' ? <TranscribeExamples /> : <TranscribeStudio />}
      <SiteFooter />
    </div>
  );
}
