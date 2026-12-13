// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// The Payload wrapper only adds its own build settings; the redirect list is ours.
vi.mock('@payloadcms/next/withPayload', () => ({ withPayload: (config: unknown) => config }));

/**
 * Client request, December 2026: rename "Data Portal" to "Data Explorer",
 * point it at the explorer, and hide the Data Portal overview page.
 * The overview's code stays in place so it can return; only the way in closes.
 */
describe('hidden Data Portal overview', () => {
  it('redirects the overview to the Data Explorer, temporarily, in both languages', async () => {
    const { default: config } = await import('../../next.config');
    const redirects = await config.redirects!();
    // 307 (not 308): browsers and search engines must not cache it, so the page can come back.
    expect(redirects).toContainEqual({ source: '/data-portal', destination: '/data-portal/explorer', permanent: false });
    expect(redirects).toContainEqual({ source: '/ar/data-portal', destination: '/ar/data-portal/explorer', permanent: false });
  });

  it('is not linked from any page, menu, breadcrumb or the sitemap', () => {
    const SRC = path.resolve(import.meta.dirname, '..');
    // A link, URL or breadcrumb item whose value is exactly the overview path.
    const LINK = /(?:href|url|item)\s*[:=]\s*\{?\s*['"`](?:https:\/\/(?:www\.)?enerqa\.co\.uk)?\/data-portal['"`#?]|(?:navLink|crumbFor)\(\s*['"`]\/data-portal['"`]/;
    const SITEMAP_ENTRY = /^\s*['"`]\/data-portal['"`],?\s*$/m;
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
          const text = fs.readFileSync(file, 'utf8');
          // The hidden page may still name itself (its canonical URL).
          if (file.endsWith(path.join('data-portal', 'page.tsx'))) continue;
          text.split('\n').forEach((line, i) => { if (LINK.test(line)) offenders.push(`${path.relative(SRC, file)}:${i + 1}`); });
          if (entry.name === 'sitemap.ts' && SITEMAP_ENTRY.test(text)) offenders.push(`${path.relative(SRC, file)} (sitemap entry)`);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });
});
