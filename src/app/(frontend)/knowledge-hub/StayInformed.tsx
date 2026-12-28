import { siteText, type SiteLanguage } from '@/lib/i18n/site';
import { pilotHref } from '@/lib/i18n/pilot';
import React from 'react';
import { Container } from '@/components/ui/Container';
import { Button } from '@/components/ui/Button';
import SubscribeForm from '@/components/SubscribeForm';
import { getPrivacyHref } from '@/lib/policies';

/**
 * K06 Stay Informed (p. 156), at the end of both collection pages: the Knowledge Hub menu
 * opens on Global Intelligence (client, Dec 2026), so the newsletter box is there too.
 * `id` is the target of the live site's /newsletter-subscription redirect (next.config.ts).
 */
export async function StayInformed({ language = 'en' }: { language?: SiteLanguage }) {
  const t = (text: string) => siteText(language, text);
  return (
    <section id="stay-informed" aria-labelledby="k06-heading" className="mt-auto scroll-mt-24 border-t border-gray-200 bg-white py-16">
      <Container>
        <div className="mx-auto grid max-w-4xl gap-8 rounded-2xl border border-gray-200 bg-[var(--color-paper-alt)] p-8 md:grid-cols-[1fr_auto] md:items-end md:p-10">
          <div>
            <h2 id="k06-heading" className="m-0 text-3xl font-bold text-[var(--color-dark)]">{t("Stay Informed")}</h2>
            <p className="m-0 mb-6 mt-3 text-lg text-gray-600">{t("Receive new Enerqa publications and selected updates.")}</p>
            {/* The same working form as the footer. */}
            <div className="max-w-md">
              <SubscribeForm language={language} tone="light" privacyHref={await getPrivacyHref()} />
            </div>
          </div>
          <Button href={pilotHref(language, '/contact?intent=project')} variant="secondary">
            {t("Discuss Your Project")}
          </Button>
        </div>
      </Container>
    </section>
  );
}
