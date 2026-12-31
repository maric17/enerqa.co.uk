import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from '@/components/LanguageProvider';
import { Answer } from './Answer';

const sources = [{ id: 'source-1', title: 'GHG Protocol Corporate Standard', url: 'https://ghgprotocol.org/standard', site: 'ghgprotocol.org' }];
const show = (text: string, language: 'en' | 'ar' = 'en') => render(<LanguageProvider language={language}><Answer text={text} sources={sources} /></LanguageProvider>).container;

describe('Answer', () => {
  it('turns a citation into a link to the real source, exactly where it stands in the sentence', () => {
    const container = show('Count **Scope 1** first [ghgprotocol.org](#source-1), then Scope 2.');
    const link = screen.getByRole('link', { name: 'Source: GHG Protocol Corporate Standard, ghgprotocol.org (opens in a new tab)' });
    expect(link).toHaveAttribute('href', 'https://ghgprotocol.org/standard');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(container.querySelector('p')?.textContent).toBe('Count Scope 1 first ghgprotocol.org, then Scope 2.');
  });

  it('adds the number from the source list when two sources share a site, so they can be told apart', () => {
    const two = [...sources, { id: 'source-2', title: 'Scope 3 Standard', url: 'https://ghgprotocol.org/scope-3', site: 'ghgprotocol.org' }];
    render(<Answer text="First [ghgprotocol.org](#source-1). Second [ghgprotocol.org](#source-2)." sources={two} />);
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['ghgprotocol.org 1', 'ghgprotocol.org 2']);
  });

  it('makes no link for a source it does not know', () => {
    show('A fact [who.int](#source-9).');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it.each([
    ['an address the model wrote itself', 'See [the calculator](https://example.com/calc).', 'See the calculator (https://example.com/calc).'],
    ['a bare address', 'See https://example.com/calc today.', 'See https://example.com/calc today.'],
    ['a script link', 'See [this](javascript:alert(1)).', 'See this.'],
  ])('shows %s as plain text, because only sources from the search are checked', (_name, text, shown) => {
    const container = show(text);
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('p')?.textContent).toBe(shown);
  });

  it('never turns HTML or images from the model into page elements', () => {
    const container = show('Hello <script>alert(1)</script> <img src="x" onerror="alert(1)">\n\n<iframe src="https://evil.example"></iframe>\n\n![a chart](https://evil.example/pixel.png)');
    expect(container.querySelector('script, img, iframe')).toBeNull();
    expect(container.textContent).toContain('a chart'); // the description stays
  });

  it('keeps the page outline in order: headings in an answer sit below the question', () => {
    show('# Steps\n\n## Collect data\n\n#### Detail');
    expect(screen.getAllByRole('heading').map(heading => heading.tagName)).toEqual(['H4', 'H4', 'H5']);
  });

  it('puts a table in a box that can be scrolled with the keyboard', () => {
    show('| Scope | Meaning |\n|---|---|\n| 1 | Fuel |');
    const box = screen.getByRole('region', { name: 'Table' });
    expect(box).toHaveAttribute('tabindex', '0');
    expect(box.querySelector('table')).not.toBeNull();
  });

  it.each([
    ['ESG تعني الممارسات البيئية والاجتماعية والحوكمة.', 'rtl'], // starts with a Latin word, but is Arabic
    ['The word "سلام" means peace.', 'ltr'],
    ['42', undefined], // nothing to go by: follows the page
  ])('reads %s from the right side', (text, direction) => {
    const box = show(text, 'ar').firstElementChild!;
    expect(box.getAttribute('dir') ?? undefined).toBe(direction);
  });
});
