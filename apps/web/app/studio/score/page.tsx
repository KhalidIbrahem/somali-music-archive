/**
 * /studio/score — the Transcription Studio: engraved score, source-free
 * synthesised audio, and the AI pipeline's confidence, side by side. The
 * Tracks view (the DAW) lives at /studio.
 */

import type { Metadata } from 'next';
import { StudioShell } from '@/components/studio/StudioShell';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/studio/score',
  title: 'Score — Studio — QaraamiGenAI',
  absoluteTitle: true,
  description:
    'Transcription studio: engraved Somali Qaraami score, audio playback, and the AI pipeline’s pitch confidence side by side.',
});

export default function StudioScorePage(): React.JSX.Element {
  return <StudioShell />;
}
