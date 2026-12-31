import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CollectionSwitch } from './CollectionSwitch';

// Client, Dec 2026: "Make the default Global Intelligence. The other option is Enerqa Publications".
it.each([
  ['en', 'Knowledge Hub collections', [['Global Intelligence', '/knowledge-hub/global-intelligence'], ['Enerqa Publications', '/knowledge-hub']]],
  ['ar', 'مجموعات مركز المعرفة', [['المستجدات العالمية', '/ar/knowledge-hub/global-intelligence'], ['منشورات إنيرقا', '/ar/knowledge-hub']]],
] as const)('offers Global Intelligence first, then Enerqa Publications (%s)', (language, name, expected) => {
  render(<CollectionSwitch active="global-intelligence" language={language} />);
  const links = within(screen.getByRole('navigation', { name })).getAllByRole('link');
  expect(links.map(link => [link.textContent, link.getAttribute('href')])).toEqual(expected);
  expect(links[0]).toHaveAttribute('aria-current', 'page');
  expect(links[1]).not.toHaveAttribute('aria-current');
});

it('names both collections in the introduction, in the same order', () => {
  render(<CollectionSwitch active="publications" />);
  expect(screen.getByText(/contains two collections: Global Intelligence and Enerqa Publications\./)).toBeInTheDocument();
});

it('is marked, so the chat bubble in the corner does not cover it', () => {
  render(<CollectionSwitch active="publications" />);
  expect(screen.getByRole('navigation', { name: 'Knowledge Hub collections' })).toHaveAttribute('data-keep-clear');
});
