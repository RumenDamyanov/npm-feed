import type { FeedItemData } from '../types/FeedItemTypes';

export const JSON_FEED_VERSION = 'https://jsonfeed.org/version/1.1';
export const JSON_FEED_MIME_TYPE = 'application/feed+json';

export interface JsonFeedHub {
  type: string;
  url: string;
}

export interface JsonFeedInput {
  title: string;
  description: string;
  link: string;
  feedUrl?: string;
  language?: string;
  icon?: string;
  favicon?: string;
  userComment?: string;
  nextUrl?: string;
  expired?: boolean;
  author?: string;
  hubs?: JsonFeedHub[];
  extensions?: Record<string, unknown>;
  items: FeedItemData[];
  pretty?: boolean;
}

interface JsonAuthor {
  name?: string;
  url?: string;
}

export function buildJsonFeed(input: JsonFeedInput): string {
  if (input.feedUrl && input.nextUrl && input.feedUrl === input.nextUrl) {
    throw new Error('next_url must not be the same as feed_url');
  }

  const document: Record<string, unknown> = {
    version: JSON_FEED_VERSION,
    title: input.title,
  };
  put(document, 'home_page_url', input.link);
  put(document, 'feed_url', input.feedUrl);
  put(document, 'description', input.description);
  put(document, 'user_comment', input.userComment);
  put(document, 'next_url', input.nextUrl);
  put(document, 'icon', input.icon);
  put(document, 'favicon', input.favicon);
  put(document, 'language', input.language);
  if (typeof input.expired === 'boolean') {
    document['expired'] = input.expired;
  }

  const author = authorFromString(input.author);
  if (author) {
    document['authors'] = [author];
  }
  const hubs = renderHubs(input.hubs ?? []);
  if (hubs.length > 0) {
    document['hubs'] = hubs;
  }
  document['items'] = uniqueItems(input.items.map(renderItem));
  applyExtensions(document, input.extensions);

  return JSON.stringify(document, null, input.pretty ? 2 : undefined);
}

function uniqueItems(items: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const seen = new Set<string>();
  for (const item of items) {
    const id = String(item['id']);
    if (seen.has(id)) {
      throw new Error(`item id must be unique: ${id}`);
    }
    seen.add(id);
  }
  return items;
}

function renderItem(item: FeedItemData): Record<string, unknown> {
  const id = item.guid ?? item.link;
  if (!id) {
    throw new Error('item id is required');
  }

  const { html, text } = itemContent(item);
  if (!html && !text) {
    throw new Error('item content_html or content_text is required');
  }

  const entry: Record<string, unknown> = { id };
  put(entry, 'url', item.link);
  put(entry, 'external_url', item.externalUrl);
  put(entry, 'title', item.title);
  put(entry, 'content_html', html);
  put(entry, 'content_text', text);
  put(entry, 'summary', item.summary);
  put(entry, 'image', item.images?.find(image => image.url)?.url);
  put(entry, 'banner_image', item.bannerImage);
  put(entry, 'date_published', rfc3339(item.pubdate));
  put(entry, 'date_modified', rfc3339(item.dateModified));
  put(entry, 'language', item.language);

  const author = authorFromString(item.author);
  if (author) {
    entry['authors'] = [author];
  }
  const tags = tagsFrom(item.category);
  if (tags.length > 0) {
    entry['tags'] = tags;
  }
  const attachments = attachmentsFrom(item);
  if (attachments.length > 0) {
    entry['attachments'] = attachments;
  }
  applyExtensions(entry, item.extensions);

  return entry;
}

function itemContent(item: FeedItemData): { html?: string; text?: string } {
  const description = item.description?.trim() ?? '';
  const plain = item.contentText?.trim();
  if (item.contentHtml?.trim()) {
    return plain ? { html: item.contentHtml, text: plain } : { html: item.contentHtml };
  }
  if (looksLikeHtml(description)) {
    return plain ? { html: description, text: plain } : { html: description };
  }
  if (plain) {
    return { text: plain };
  }
  return description ? { text: description } : {};
}

function looksLikeHtml(value: string): boolean {
  return value.includes('<') && value.includes('>');
}

function tagsFrom(category: FeedItemData['category']): string[] {
  if (!category) {
    return [];
  }
  return (Array.isArray(category) ? category : [category]).filter(tag => tag.trim() !== '');
}

function attachmentsFrom(item: FeedItemData): Array<Record<string, unknown>> {
  const sources = [...(item.enclosure ? [item.enclosure] : []), ...(item.enclosures ?? [])];
  const seen = new Set<string>();
  const attachments: Array<Record<string, unknown>> = [];

  for (const source of sources) {
    if (!source.url || !source.type || seen.has(source.url)) {
      continue;
    }
    seen.add(source.url);
    const attachment: Record<string, unknown> = {
      url: source.url,
      mime_type: source.type,
    };
    put(attachment, 'title', source.title);
    if (typeof source.length === 'number' && source.length > 0) {
      attachment['size_in_bytes'] = source.length;
    }
    if (typeof source.duration === 'number' && source.duration > 0) {
      attachment['duration_in_seconds'] = source.duration;
    }
    attachments.push(attachment);
  }

  return attachments;
}

function authorFromString(value: string | undefined): JsonAuthor | undefined {
  const author = value?.trim() ?? '';
  if (!author) {
    return undefined;
  }
  const wrapped = author.match(/^(\S+@\S+)\s+\((.*)\)$/);
  if (wrapped) {
    const result: JsonAuthor = { url: `mailto:${wrapped[1]}` };
    const name = wrapped[2]?.trim();
    if (name) {
      result.name = name;
    }
    return result;
  }
  if (author.includes('@') && !author.includes(' ')) {
    return { name: author, url: `mailto:${author}` };
  }
  return { name: author };
}

function renderHubs(hubs: JsonFeedHub[]): JsonFeedHub[] {
  return hubs.map(hub => {
    if (!hub.type || !hub.url) {
      throw new Error('hub type and url are required');
    }
    return { type: hub.type, url: hub.url };
  });
}

function applyExtensions(
  target: Record<string, unknown>,
  extensions: Record<string, unknown> | undefined
): void {
  if (!extensions) {
    return;
  }
  for (const [key, value] of Object.entries(extensions)) {
    if (/^_[A-Za-z][A-Za-z0-9_]*$/.test(key)) {
      target[key] = value;
    }
  }
}

function rfc3339(value: Date | string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  return date.toISOString();
}

function put(target: Record<string, unknown>, key: string, value: string | undefined): void {
  if (value) {
    target[key] = value;
  }
}
