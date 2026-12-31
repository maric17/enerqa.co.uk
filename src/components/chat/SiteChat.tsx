import { getPrivacyHref } from '@/lib/policies';
import { ChatBubble } from './ChatBubble';

/** The chat bubble for the page layouts. A part of its own, because only this waits for the list of policies. */
export async function SiteChat() {
  return <ChatBubble privacyHref={await getPrivacyHref()} />;
}
