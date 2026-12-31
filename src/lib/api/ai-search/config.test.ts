import { afterEach, describe, expect, it, vi } from 'vitest';
import { enabledProviders, providerEnabled } from '../core/registry';
import { AI_SEARCH_CONFIG, aiSearchEnabled, costOf, worstCaseUsd } from './config';

afterEach(() => vi.unstubAllEnvs());

describe('the one on/off setting', () => {
  it.each([
    ['true', 'key', true],
    ['', 'key', false], // the live site today: nothing set, so nothing changes
    ['TRUE', 'key', false], ['1', 'key', false], ['yes', 'key', false],
    ['true', '', false], ['true', '   ', false],
  ])('AI_SEARCH_ENABLED=%j with key %j gives %s', (setting, key, expected) => {
    vi.stubEnv('AI_SEARCH_ENABLED', setting);
    vi.stubEnv('OPENAI_API_KEY', key);
    expect(aiSearchEnabled()).toBe(expected);
  });

  it('does not start the paid news review, nor list OpenAI on the public Sources page', () => {
    vi.stubEnv('AI_SEARCH_ENABLED', 'true');
    vi.stubEnv('OPENAI_API_KEY', 'key');
    expect(providerEnabled('openai')).toBe(false); // reviewNewsItems() stops at this flag
    expect(enabledProviders().map(provider => provider.id)).not.toContain('openai');
  });
});

it('stops at the $25 a month agreed on the client call', () => expect(AI_SEARCH_CONFIG.monthlyBudgetUsd).toBe(25));

// Worked out by hand with Luna's prices. With another model they are skipped, so changing the model stays a one-line change.
describe.runIf(AI_SEARCH_CONFIG.model === 'gpt-6-luna')('what a request costs', () => {
  it('prices plain, cached, written and output tokens and each web search separately', () => {
    // Per million: 100,000 plain x $0.10, 80,000 cached x $0.01, 20,000 written x $0.125, 10,000 output x $0.50. Then 2 searches x $0.01.
    expect(costOf({ input: 200_000, cached: 80_000, written: 20_000, output: 10_000, searches: 2 })).toBeCloseTo(0.01 + 0.0008 + 0.0025 + 0.005 + 0.02, 8);
  });

  it('charges the long price for all of a request once it reads more than 272,000 tokens', () => {
    const request = { input: 272_000, cached: 100_000, written: 72_000, output: 10_000, searches: 1 };
    expect(costOf(request)).toBeCloseTo(0.01 + 0.001 + 0.009 + 0.005 + 0.01, 8);
    // One token more. Per million: 100,001 plain x $0.20, 100,000 cached x $0.02, 72,000 written x $0.25, 10,000 output x $0.75.
    expect(costOf({ ...request, input: 272_001 })).toBeCloseTo(0.0200002 + 0.002 + 0.018 + 0.0075 + 0.01, 8);
  });

  it('sets aside the dearest possible question', () => {
    // Up to 120,000 tokens of text at $0.125 and 4,400 tokens written at $0.50, over the three calls.
    expect(worstCaseUsd(false)).toBeCloseTo(0.015 + 0.0022, 8);
    // With search: a full 128,000-token window read four times at the long price of $0.25, 2,400 written at $0.75, three searches.
    expect(worstCaseUsd(true)).toBeCloseTo(worstCaseUsd(false) + 0.128 + 0.0018 + 0.03, 8);
  });
});
