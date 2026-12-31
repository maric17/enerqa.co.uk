import { z } from 'zod';
import type { Basis, Source } from './contract';

// Only the parts we read. Anything unexpected from OpenAI ends as "failed", never as a half-shown answer.
const providerResponse = z.object({
  status: z.string(),
  incomplete_details: z.object({ reason: z.string().nullish() }).nullish(),
  output: z.array(z.object({
    type: z.string(),
    status: z.string().nullish(),
    content: z.array(z.object({
      type: z.string(),
      text: z.string().nullish(),
      annotations: z.array(z.object({ type: z.string(), url: z.string().nullish(), title: z.string().nullish(), start_index: z.number().nullish(), end_index: z.number().nullish() })).nullish(),
    })).nullish(),
  })),
});

export type ReadAnswer = { state: 'complete' | 'refused' | 'failed'; basis: Basis; text: string; sources: Source[]; cutShort: boolean };

/** The clean address and its site name, or null when it is not a normal web link. */
function webLink(raw: string): { url: string; site: string } | null {
  // OpenAI adds its own tracking tag. Cut it by hand: URLSearchParams would re-encode the rest of the address.
  const url = raw.replace(/([?&])utm_source=openai(&|(?=#|$))/, (_all, lead, next) => (next === '&' ? lead : ''));
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? { url, site: hostname.replace(/^www\./, '') } : null;
  } catch {
    return null;
  }
}

/**
 * Turn one part of the answer into Markdown whose citations are links to "#source-1", "#source-2"…
 * OpenAI counts whole characters (code points), so the text is cut as an array of characters:
 * plain string positions would drift after every emoji.
 */
function withCitations(text: string, annotations: { type: string; url?: string | null; title?: string | null; start_index?: number | null; end_index?: number | null }[], sources: Source[]): string {
  const characters = [...text];
  const cited = annotations
    .filter(a => a.type === 'url_citation' && Number.isInteger(a.start_index) && Number.isInteger(a.end_index) && a.start_index! >= 0 && a.end_index! > a.start_index! && a.end_index! <= characters.length)
    .sort((a, b) => a.start_index! - b.start_index!);
  let out = '';
  let position = 0;
  for (const { url, title, start_index, end_index } of cited) {
    if (start_index! < position) continue; // overlaps the previous citation
    const quoted = characters.slice(start_index!, end_index!).join('');
    const link = webLink(url ?? '');
    let mark = '';
    if (link) {
      let source = sources.find(s => s.url === link.url);
      if (!source) {
        source = { id: `source-${sources.length + 1}`, title: (title?.trim() || link.site).slice(0, 160), ...link };
        sources.push(source);
      }
      mark = `[${link.site}](#${source.id})`;
    }
    // Usually the marked part is only a reference, "([site](address))", and our link replaces it.
    // When it is part of the sentence, the words stay and our link follows them.
    const words = /^\(.*\)$/.test(quoted) ? '' : quoted.replace(/^\[([^\]]*)\]\(.*\)$/, (_all, label) => (label.includes(' ') ? label : ''));
    out += characters.slice(position, start_index!).join('') + [words, mark].filter(Boolean).join(' ');
    position = end_index!;
  }
  return out + characters.slice(position).join('');
}

/** Read a Responses API result: the text, its sources, and an honest label for what it rests on. */
export function readAnswer(raw: unknown): ReadAnswer {
  const nothing: ReadAnswer = { state: 'failed', basis: 'none', text: '', sources: [], cutShort: false };
  const parsed = providerResponse.safeParse(raw);
  if (!parsed.success) return nothing;
  const { status, incomplete_details, output } = parsed.data;
  if (output.some(item => item.content?.some(part => part.type === 'refusal')) || incomplete_details?.reason === 'content_filter') return { ...nothing, state: 'refused' };
  const cutShort = status === 'incomplete' && incomplete_details?.reason === 'max_output_tokens';
  if (status !== 'completed' && !cutShort) return nothing;

  const sources: Source[] = [];
  const text = output.flatMap(item => (item.type === 'message' ? item.content ?? [] : []))
    .filter(part => part.type === 'output_text' && part.text)
    .map(part => withCitations(part.text!, part.annotations ?? [], sources)).join('\n\n').trim();
  if (!text) return nothing;

  const searches = output.filter(item => item.type === 'web_search_call');
  let basis: Basis = 'knowledge';
  if (sources.length) basis = 'web';
  else if (searches.some(search => search.status === 'completed')) basis = 'unverified';
  else if (searches.length) basis = 'search_failed';
  return { state: 'complete', basis, text, sources, cutShort };
}
