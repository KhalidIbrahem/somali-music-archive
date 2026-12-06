/**
 * /generate — Abuur, the generation studio (server shell).
 * With NEXT_PUBLIC_GENERATE_SERVED_ONLY (the default) the page lists the
 * adapters the local generation service serves and calls it through the AI
 * service (components/generate/ServedGenerationStudio.tsx); with the flag off
 * it is the earlier provider-tier form through the Node API
 * (components/generate/GenerationStudio.tsx). With NEXT_PUBLIC_AI_SERVICE_MODE=off
 * (no service attached, the public site) it shows clips generated ahead of
 * time (components/generate/GenerateExamples.tsx).
 */

import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { GenerateExamples } from '@/components/generate/GenerateExamples';
import { GenerationStudio } from '@/components/generate/GenerationStudio';
import { ServedGenerationStudio } from '@/components/generate/ServedGenerationStudio';
import { flags } from '@/lib/flags';
import { buildBreadcrumbJsonLd, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/generate',
  title: 'Somali Music AI Generator — Create Qaraami & Somali Songs | QaraamiGenAI',
  absoluteTitle: true,
  description:
    'Generate authentic Somali music and Qaraami melodies with AI (Hees Soomaali AI). Fine-tuned neural audio models rooted in traditional Somali pentatonic scales and Kaban acoustics.',
  keywords: [
    'somali music ai',
    'Somali AI music generator',
    'generate somali music',
    'Somali music AI generator',
    'qaraami ai',
    'Hees Soomaali AI',
    'Muusig Soomaali AI',
  ],
});

const BREADCRUMB_LD = buildBreadcrumbJsonLd([
  { name: 'QaraamiGenAI', path: '/' },
  { name: 'Generate (Abuur)', path: '/generate' },
]);

export default function GeneratePage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-bg-primary text-ink-primary">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_LD) }}
      />
      <SiteHeader active="Generate" />
      {flags.aiServiceMode === 'off' ? (
        <GenerateExamples />
      ) : flags.generateServedOnly ? (
        <ServedGenerationStudio />
      ) : (
        <GenerationStudio />
      )}
      <SiteFooter />
    </div>
  );
}
