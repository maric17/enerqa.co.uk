import React, { cache, Suspense } from 'react';
import type { Metadata } from 'next';
import Link from '@/components/ui/SiteLink';
import { ArrowRight } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { PageHero } from '@/components/ui/PageHero';
import { getPayload } from 'payload';
import configPromise from '@payload-config';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { DOMAIN_FEEDS, newsPhrases, SPECIALIST_PROVIDER } from '@/lib/feeds/contextual';
import { providerEnabled } from '@/lib/api/core/registry';
import { NewsFeed } from '@/components/feeds/NewsFeed';
import { ResearchFeed } from '@/components/feeds/ResearchFeed';
import { OfficialFeed } from '@/components/feeds/OfficialFeed';
import { RelatedPublications } from '@/components/feeds/RelatedPublications';
import { RelatedDataset } from '@/components/feeds/RelatedDataset';
import { relatedDataHref } from '@/lib/data-portal/relatedIndicators';
import { CuratedSources } from '@/components/feeds/CuratedSources';
import { FeedSkeleton } from '@/components/feeds/feedParts';
import { SourceUnavailable } from '@/components/ui/SourceUnavailable';
import { getArabicDomain } from '@/lib/i18n/domains';
import { domainLocalePreview } from '@/lib/i18n/domainLocalePreview';
import { intelligenceText } from '@/lib/i18n/intelligence';
import { pilotHref } from '@/lib/i18n/pilot';
import { siteText, type SiteLanguage } from '@/lib/i18n/site';

type Props = { params: Promise<{ slug: string }> };

/**
 * Fetch one domain by slug.
 *
 * Wrapped in React's `cache` so that generateMetadata and the page component
 * share a single database query instead of each running their own. `depth: 1`
 * makes Payload populate the relevantIndustries relationship with the actual
 * industry documents rather than just their IDs.
 */
const getDomain = cache(async (slug: string, language: SiteLanguage) => {
  // Read saved editor selections on each request so CMS changes need no rebuild.
  await connection();
  const payload = await getPayload({ config: configPromise });
  const result = await payload.find({
    collection: 'domains',
    ...(domainLocalePreview ? { locale: language, fallbackLocale: false as const } : {}),
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 1,
  });
  return result.docs[0] ?? null;
});

// Handoff p. 227: every substantive page needs a unique title and description.
// generateMetadata (not the static `metadata` object) because the values come
// from the CMS record for this slug.
export async function domainMetadata({ params }: Props, language: SiteLanguage = 'en'): Promise<Metadata> {
  const { slug } = await params;
  const domain: any = await getDomain(slug, language);

  if (!domain) return { title: 'Domain not found' };

  const translation = language === 'ar' && !domainLocalePreview ? getArabicDomain(slug) : undefined;
  return {
    title: translation?.title ?? (domain.metaTitle || domain.title),
    // Fall back to the first ~155 characters of the approved narrative so a
    // domain is never published with an empty description.
    description:
      translation?.metaDescription ?? (domain.metaDescription || String(domain.heroNarrative || '').slice(0, 155)),
    alternates: { canonical: pilotHref(language, `/domains/${slug}`) },
  };
}

export async function DomainContent({ params, language = 'en' }: Props & { language?: SiteLanguage }) {
  const { slug } = await params;
  const t = (text: string) => siteText(language, text);
  const translation = language === 'ar' && !domainLocalePreview ? getArabicDomain(slug) : undefined;

  const domain: any = await getDomain(slug, language);

  if (!domain) {
    notFound();
  }

  const {
    title,
    heroNarrative,
    ctaText,
    capabilities,
    heroImage,
    relevantIndustries,
    policyUpdates,
    lifecycleNarrative,
    topicPhrase,
  } = domain;

  const displayTitle = translation?.title ?? title;
  const topic = translation?.topic ?? topicPhrase;
  const capabilityHeading = (capability: { slug: string; heading: string }) =>
    translation?.capabilities[capability.slug]?.heading ?? capability.heading;

  // Per-domain news baskets, research themes and official sources from the
  // handoff's "Contextual API and link configuration" (pp. 30, 38, 49, 60).
  const feed = DOMAIN_FEEDS[slug];
  // Where a failed feed sends the visitor instead (p. 4).
  const nearest = { href: `/knowledge-hub/global-intelligence?domain=${slug}`, label: t('browse Global Intelligence') };
  // Disabled sources use the explanatory state; reserve its height while
  // enabled sources load their cards (L516).
  const officialLive = Boolean(feed?.specialistFeeds.some((f) => providerEnabled(SPECIALIST_PROVIDER[f])));

  const heroImageUrl =
    heroImage && typeof heroImage === 'object' && 'url' in heroImage ? heroImage.url : null;

  // depth: 1 gives us full industry documents, but Payload returns bare IDs if
  // depth is ever lowered - filter to objects so the map below is always safe.
  const industries = Array.isArray(relevantIndustries)
    ? relevantIndustries.filter((i: unknown) => i && typeof i === 'object')
    : [];


  return (
    <div className="flex flex-col min-h-screen bg-[var(--paper)]">
      {/* C01 - INITIAL VIEW (Top viewport fold y 0 to y 768) */}
      <PageHero
        title={displayTitle}
        language={language}
        imageUrl={heroImageUrl}
        breadcrumbs={
          <>
            <Link href="/" className="text-white/80 hover:text-white transition-colors no-underline">{t("Home")}</Link> / <Link href="/domains-and-industries" className="text-white/80 hover:text-white transition-colors no-underline">{t("Domains & Industries")}</Link> / <span className="text-white" aria-current="page">{displayTitle}</span>
          </>
        }
      />

      {/* Narrative, CTA & capability anchors */}
      <section className="bg-white py-16 lg:py-24 border-b border-slate-200">
        <Container>
          <div className="flex flex-col lg:flex-row gap-12 lg:gap-24 items-start">
            <div className="flex-1">
              <p className="text-[20px] md:text-[24px] leading-relaxed text-slate-700 font-light m-0 whitespace-pre-line">
                {translation?.introduction ?? heroNarrative}
              </p>
            </div>

            <div className="w-full lg:w-[350px] shrink-0 flex flex-col items-start lg:items-end gap-6">
              <Link
                href={`/contact?domain=${slug}`}
                className="inline-flex items-center justify-center gap-2 bg-slate-900 text-white font-semibold py-4 px-8 rounded-full hover:bg-slate-800 transition-colors text-[15px] w-full"
              >
                {t(ctaText || 'Discuss Your Project')}
                <ArrowRight className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
              </Link>

              {/* Topic filters: jump links to the capability anchors below (p. 21) */}
              {capabilities && capabilities.length > 0 && (
                <nav aria-label={t("Jump to a work area")} className="flex flex-wrap lg:justify-end gap-2">
                  {capabilities.map((cap: any) => (
                    <Link
                      key={cap.id}
                      href={`#${cap.slug}`}
                      className="text-[13px] font-semibold text-slate-500 py-1.5 px-4 rounded-full border border-slate-200 hover:border-slate-900 hover:text-slate-900 transition-colors"
                    >
                      {capabilityHeading(cap)}
                    </Link>
                  ))}
                </nav>
              )}
            </div>
          </div>
        </Container>
      </section>

      {/* C02-C08 - CAPABILITY SECTIONS.
          Handoff p. 21: all capability narrative stays visible in the page HTML
          and is reachable by section anchors - no tabs, no accordions. */}
      {capabilities && capabilities.length > 0 && (
        <section className="py-24 bg-white border-b border-slate-200">
          <Container>
            <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-12 lg:gap-16">
              <div className="lg:sticky lg:top-[120px] self-start">
                <h2 className="text-3xl lg:text-4xl font-bold text-slate-900 tracking-tight m-0">{t("Our Capabilities")}</h2>
                <div className="w-12 h-1 bg-slate-900 mt-6"></div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-16">
                {capabilities.map((cap: any, idx: number) => {
                  const capability = translation?.capabilities[cap.slug];
                  const isLastAndOdd = idx === capabilities.length - 1 && capabilities.length % 2 !== 0;
                  return (
                    <div
                      key={cap.id}
                      id={cap.slug}
                      lang={translation && !capability ? 'en' : undefined}
                      dir={translation && !capability ? 'ltr' : undefined}
                      className={`scroll-mt-[120px] border-t-2 border-slate-900 pt-6 ${isLastAndOdd ? 'md:col-span-2' : ''}`}
                    >
                      <h3 className="text-2xl font-bold text-slate-900 mb-4 tracking-tight">
                        {capabilityHeading(cap)}
                      </h3>
                      <div className="prose prose-lg prose-p:text-slate-600 prose-p:leading-relaxed max-w-none whitespace-pre-line">
                        {capability?.narrative ?? cap.narrative}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Container>
        </section>
      )}

      {/* CI - RELEVANT INDUSTRIES (handoff p. 28) */}
      <section className="py-20 bg-[var(--ink-soft)] text-white">
        <Container>
          <div className="max-w-3xl mb-12">
            <h2 className="text-3xl font-bold mb-4">{t("Relevant Industries")}</h2>
            <p className="text-lg text-gray-300">
              {t("Explore how this domain applies to the operational and investment priorities of different industries.")}
            </p>
          </div>

          {/* Real industry links only. When the taxonomy mapping is not set yet we
              show nothing here rather than placeholder cards - handoff p. 4 rules
              out empty or fake links, and p. 28 rules out logo-based navigation. */}
          {industries.length > 0 && (
            <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8 list-none p-0 m-0">
              {industries.map((industry: any) => (
                <li key={industry.id}>
                  <Link
                    href={`/industries/${industry.slug}`}
                    className="block h-full bg-[var(--ink)] p-6 rounded-[var(--r-md)] border border-gray-700/50 hover:border-[var(--green)] transition-colors"
                  >
                    <span className="text-sm font-bold text-white">{t(industry.title)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <Link href="/domains-and-industries#industries" className="inline-flex items-center gap-2 text-[var(--green)] font-semibold hover:text-white transition-colors">
            {t("Explore All Industries")} <ArrowRight className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </Container>
      </section>

      {/* CL - PROJECT DEVELOPMENT & LIFECYCLE (handoff p. 28).
          Handoff p. 227: this module points back to the one canonical lifecycle page. */}
      <section className="py-20 bg-[var(--paper-alt)]">
        <Container>
          <div className="max-w-4xl border-s-4 border-[var(--color-secondary)] ps-8 lg:ps-12">
            <h2 className="text-3xl font-bold text-[var(--ink)] mb-6">{t("Project Development and Lifecycle Support")}</h2>
            {/* The approved domain-specific paragraph (pp. 28, 37, 47, 58). The
                old generic sentence here was not in the handoff. */}
            {(translation?.lifecycle ?? lifecycleNarrative) && (
              <p className="text-lg text-[var(--ink-soft)] mb-8 leading-relaxed">{translation?.lifecycle ?? lifecycleNarrative}</p>
            )}
            <Link href="/project-development" className="inline-flex items-center gap-2 text-[var(--color-secondary)] font-semibold hover:text-[var(--color-secondary-dark)] transition-colors">
              {t("Explore Our Project Development Approach")} <ArrowRight className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
            </Link>
          </div>
        </Container>
      </section>

      {/* CN - LATEST NEWS (pp. 29, 37, 48, 58). Separately labelled from
          research, as p. 21 requires. Streams in behind a same-size skeleton so
          a slow provider never blocks the page or shifts its layout (p. 226). */}
      <section className="py-20 bg-[var(--paper)] border-t border-[var(--line)]">
        <Container>
          <div className="flex justify-between items-end gap-6 mb-4">
            <h2 className="text-3xl font-bold text-[var(--ink)]">{t("Latest News")}</h2>
            <Link href={`/knowledge-hub/global-intelligence?domain=${slug}`} className="text-sm font-semibold text-[var(--color-secondary)] hover:underline shrink-0">
              {t("View All News")}
            </Link>
          </div>
          {topic && (
            <p className="text-lg text-[var(--ink-soft)] leading-relaxed max-w-4xl mb-8">
              {language === 'ar' ? `تابع المستجدات في ${topic}. نختار العناوين ذات الصلة بهذا المجال، ونربطها بالناشرين الأصليين.` : `Follow developments in ${topic}. Headlines are selected for relevance to this domain and linked to their original publishers.`}
            </p>
          )}
          {feed ? (
            // L516: on one column, reserve one card - the empty state is the
            // same height - rather than three stacked cards that rarely all arrive.
            <Suspense fallback={<FeedSkeleton language={language} cards={3} mobileCards={1} />}>
              <NewsFeed phrases={newsPhrases(feed)} baskets={feed.newsBaskets} basket={feed.newsBasket} limit={3} nearest={nearest} language={language} />
            </Suspense>
          ) : (
            <SourceUnavailable language={language} className="min-h-[220px]" />
          )}
        </Container>
      </section>

      {/* CR - RESEARCH: OpenAlex (is_oa) first, DOAJ supplementary. */}
      <section className="py-20 bg-[var(--paper)] border-b border-[var(--line)]">
        <Container>
          <div className="flex justify-between items-end gap-6 mb-4">
            <h2 className="text-3xl font-bold text-[var(--ink)]">{intelligenceText(language, 'Research')}</h2>
            <Link href={`/knowledge-hub/global-intelligence?type=research&domain=${slug}`} className="text-sm font-semibold text-[var(--color-secondary)] hover:underline shrink-0">
              {t("Explore Research")}
            </Link>
          </div>
          {topic && (
            <p className="text-lg text-[var(--ink-soft)] leading-relaxed max-w-4xl mb-8">
              {language === 'ar' ? `استكشف البحوث والمنشورات الفنية التي تدعم القرارات في ${topic}. ويذكر كل سجل أسماء المؤلفين ومصدر النشر وتاريخه، مع رابط للعمل الأصلي.` : `Explore research and technical publications that inform decisions in ${topic}. Each record identifies its authors, publication source and date, with a link to the original work.`}
            </p>
          )}
          {feed ? (
            <Suspense fallback={<FeedSkeleton language={language} cards={4} mobileCards={2} columns="md:grid-cols-2" cardHeight="h-[240px]" />}>
              <ResearchFeed themes={feed.researchThemes} limit={4} nearest={nearest} language={language} />
            </Suspense>
          ) : (
            <SourceUnavailable language={language} className="min-h-[240px]" />
          )}
        </Container>
      </section>

      {/* CP / EP / NP / BP - POLICY AND OFFICIAL UPDATES (handoff pp. 29, 37, 48, 59).
          The heading differs per domain, so it comes from the CMS record. The
          whole section is hidden when no heading is set, rather than shipping an
          empty module. */}
      {policyUpdates?.heading && (
        <section className="py-20 bg-[var(--paper-alt)]">
          <Container>
            <div className="flex justify-between items-end mb-8 max-w-4xl">
              <h2 className="text-3xl font-bold text-[var(--ink)]">{translation?.policyHeading ?? policyUpdates.heading}</h2>
              <Link href={`/knowledge-hub/global-intelligence?type=official&domain=${slug}`} className="text-sm font-semibold text-[var(--color-secondary)] hover:underline">
                {t("View All Updates")}
              </Link>
            </div>

            {policyUpdates.narrative && (
              <p className="text-lg text-[var(--ink-soft)] leading-relaxed max-w-4xl mb-8">
                {t(policyUpdates.narrative)}
              </p>
            )}

            <div className="max-w-4xl">
              {feed ? (
                <Suspense
                  fallback={
                    officialLive ? <FeedSkeleton language={language} cards={3} columns="" cardHeight="h-[96px]" /> : <FeedSkeleton language={language} cards={1} columns="" cardHeight="h-[200px]" />
                  }
                >
                  <OfficialFeed feed={feed} limit={3} nearest={nearest} language={language} />
                </Suspense>
              ) : (
                <SourceUnavailable language={language} className="min-h-[200px]" />
              )}
            </div>

            {/* Handoff p. 29: organisation, document type and publication date must
                be clearly identified - the source line names who supplies them. */}
            {policyUpdates.sourceNote && (
              <p className="text-sm text-[var(--ink-muted)] max-w-4xl mt-4">
                {translation?.sourceNote ?? policyUpdates.sourceNote}
              </p>
            )}

            {/* pp. 29, 48, 59: the curated official source links beside the live
                feed. Static, so outside the Suspense boundary. */}
            <div className="max-w-4xl">
              <CuratedSources domainSlug={slug} language={language} />
            </div>
          </Container>
        </section>
      )}

      {/* CD - RELATED DATA */}
      <section className="py-20 bg-[var(--paper)]">
        <Container>
          <div className="flex justify-between items-end mb-8 max-w-4xl">
            <h2 className="text-3xl font-bold text-[var(--ink)]">{t("Related Data")}</h2>
            <Link href={relatedDataHref('domains', slug)} className="text-sm font-semibold text-[var(--color-secondary)] hover:underline">
              {t("Explore Related Data")}
            </Link>
          </div>
          <p className="text-lg text-[var(--ink-soft)] leading-relaxed max-w-4xl mb-8">
            {t("Explore open-access datasets through charts and accessible tables. Each view identifies its source, geography, observation period, units and update date. Open a dataset to review the methodology and download data free of charge.")}
          </p>
          {/* Client feedback: rank up to five available Explorer indicators. */}
          <RelatedDataset field="domains" slug={slug} language={language} />
        </Container>
      </section>

      {/* CK - ENERQA PUBLICATION */}
      <section className="py-20 bg-[var(--paper)]">
        <Container>
          <div className="flex justify-between items-end mb-8 max-w-4xl">
            <h2 className="text-3xl font-bold text-[var(--ink)]">{t("Publications")}</h2>
            <Link href={`/knowledge-hub?domain=${slug}`} className="text-sm font-semibold text-[var(--color-secondary)] hover:underline">
              {t("Explore Publications")}
            </Link>
          </div>
          {topic && (
            <p className="text-lg text-[var(--ink-soft)] leading-relaxed max-w-4xl mb-8">
              {language === 'ar' ? `اقرأ تحليلات إنيرقا ورؤاها العملية المتعلقة بموضوعات ${topic}.` : `Read Enerqa’s analysis and practical perspectives related to ${topic}.`}
            </p>
          )}
          <div className="max-w-4xl">
            <RelatedPublications field="domains" id={domain.id} limit={3} language={language} />
          </div>
        </Container>
      </section>

      {/* CA - DISCUSS YOUR PROJECT */}
      <section className="py-24 bg-[var(--ink)] text-white text-center">
        <Container>
          <h2 className="text-4xl font-bold mb-6">{t("Discuss Your Project")}</h2>
          <p className="text-xl text-gray-300 mb-10 max-w-2xl mx-auto leading-relaxed">
            {t("Share your priorities, project stage and the questions that need to be resolved. The engagement can focus on a defined workstream or a broader development process.")}
          </p>
          <Link
            href={`/contact?domain=${slug}`}
            className="inline-flex items-center gap-2 bg-[var(--green)] text-[var(--ink)] font-bold py-4 px-10 rounded-full hover:bg-[var(--paper)] hover:text-[var(--ink)] transition-colors text-lg"
          >
            {t("Discuss Your Project")}
            <ArrowRight className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </Container>
      </section>
    </div>
  );
}
