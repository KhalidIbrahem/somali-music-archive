/**
 * /portfolio — the ten-minute reviewer path (portfolio-v1): five stops with no
 * login and no setup (components/portfolio/PortfolioHub.tsx).
 */

import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { PortfolioHub } from '@/components/portfolio/PortfolioHub';
import { buildBreadcrumbJsonLd, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/portfolio',
  title: 'Portfolio: QaraamiGen Somali Music AI in Ten Minutes',
  description:
    'Transcription, generation and evaluation for Somali Qaraami: listening pairs, live browser tools, sheet music scores, measured results and open code.',
  keywords: [
    'QaraamiGen portfolio',
    'Somali music AI demo',
    'Khalid Ibrahim music AI',
    'computational ethnomusicology',
  ],
});

const BREADCRUMB_LD = buildBreadcrumbJsonLd([
  { name: 'QaraamiGenAI', path: '/' },
  { name: 'Portfolio', path: '/portfolio' },
]);

export default function PortfolioPage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-bg-primary text-ink-primary">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_LD) }}
      />
      <SiteHeader />
      <PortfolioHub />
      <SiteFooter />
    </div>
  );
}
