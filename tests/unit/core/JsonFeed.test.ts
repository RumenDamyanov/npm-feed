import { Feed, JSON_FEED_MIME_TYPE, JSON_FEED_VERSION } from '../../../src';

describe('JSON Feed 1.1', () => {
  it('encodes the version 1.1 document', () => {
    const feed = new Feed({ prettyPrint: false });
    feed
      .setTitle('My Example Feed')
      .setDescription('Posts from the example site')
      .setLink('https://example.org/')
      .setFeedUrl('https://example.org/feed.json')
      .setLanguage('en-US')
      .setImage({ url: 'https://example.org/icon.png' })
      .setFavicon('https://example.org/favicon.png')
      .setUserComment('For humans reading the raw JSON.')
      .setNextUrl('https://example.org/feed.json?page=2')
      .setExpired(false)
      .setManagingEditor('editor@example.org (Example Editor)')
      .setHubs([{ type: 'WebSub', url: 'https://example.org/hub' }])
      .addExtension('_example', { about: 'https://example.org/ext' })
      .addExtension('plain', 'ignored');

    feed.addItem({
      title: 'Hello',
      description: '<p>Hello, world!</p>',
      contentText: 'Hello, world!',
      summary: 'A greeting',
      link: 'https://example.org/hello',
      guid: 'https://example.org/hello',
      author: 'ada@example.org (Ada)',
      pubdate: new Date('2026-03-01T15:04:05Z'),
      dateModified: '2026-03-01T17:04:05Z',
      category: ['greetings'],
      language: 'en',
      externalUrl: 'https://example.org/elsewhere',
      bannerImage: 'https://example.org/banner.jpg',
      images: [{ url: 'https://example.org/hello.jpg' }],
      enclosure: {
        url: 'https://example.org/hello.mp3',
        type: 'audio/mpeg',
        length: 2048,
        title: 'Audio',
        duration: 95,
      },
      extensions: { _item: { featured: true }, plain: 'ignored' },
    });

    const document = JSON.parse(feed.toJSONFeed()) as Record<string, unknown>;

    expect(document['version']).toBe(JSON_FEED_VERSION);
    expect(JSON_FEED_MIME_TYPE).toBe('application/feed+json');
    expect(document['home_page_url']).toBe('https://example.org/');
    expect(document['feed_url']).toBe('https://example.org/feed.json');
    expect(document['icon']).toBe('https://example.org/icon.png');
    expect(document['expired']).toBe(false);
    expect(document['author']).toBeUndefined();
    expect(document['authors']).toEqual([
      { name: 'Example Editor', url: 'mailto:editor@example.org' },
    ]);
    expect(document['_example']).toEqual({ about: 'https://example.org/ext' });
    expect(document['plain']).toBeUndefined();
    expect(feed.getFeedUrl()).toBe('https://example.org/feed.json');

    const item = (document['items'] as Array<Record<string, unknown>>)[0]!;
    expect(item['id']).toBe('https://example.org/hello');
    expect(item['content_html']).toBe('<p>Hello, world!</p>');
    expect(item['content_text']).toBe('Hello, world!');
    expect(item['date_published']).toBe('2026-03-01T15:04:05.000Z');
    expect(item['date_modified']).toBe('2026-03-01T17:04:05.000Z');
    expect(item['tags']).toEqual(['greetings']);
    expect(item['attachments']).toEqual([
      {
        url: 'https://example.org/hello.mp3',
        mime_type: 'audio/mpeg',
        title: 'Audio',
        size_in_bytes: 2048,
        duration_in_seconds: 95,
      },
    ]);
    expect(item['_item']).toEqual({ featured: true });
    expect(item['plain']).toBeUndefined();
  });

  it('prefers explicit plain text and accepts an email-only author', () => {
    const feed = new Feed();
    feed.setTitle('Notes').setDescription('Short notes').setLink('https://example.org/');
    feed.setManagingEditor('solo@example.org');
    feed.addItem({
      title: 'Note',
      description: 'Plain description',
      contentText: 'Preferred text',
      link: 'https://example.org/note',
    });

    const document = JSON.parse(feed.toJSONFeed()) as {
      authors: Array<Record<string, string>>;
      items: Array<Record<string, unknown>>;
    };
    expect(document.authors[0]).toEqual({
      name: 'solo@example.org',
      url: 'mailto:solo@example.org',
    });
    expect(document.items[0]?.['content_text']).toBe('Preferred text');
    expect(document.items[0]?.['content_html']).toBeUndefined();
  });

  it('uses plain text and skips incomplete attachments', () => {
    const feed = new Feed();
    feed.setTitle('Notes').setDescription('Short notes').setLink('https://example.org/');
    feed.addItem({
      title: 'Note',
      description: 'Just plain text',
      link: 'https://example.org/note',
      author: 'Ada Lovelace',
      category: 'notes',
      enclosure: { url: 'https://example.org/note.mp3', type: 'audio/mpeg' },
      enclosures: [
        { url: 'https://example.org/note.mp3', type: 'audio/mpeg' },
        { url: 'https://example.org/skip.mp3', type: '' },
      ],
    });

    const item = (JSON.parse(feed.toJSONFeed()) as { items: Array<Record<string, unknown>> })
      .items[0]!;
    expect(item['content_html']).toBeUndefined();
    expect(item['content_text']).toBe('Just plain text');
    expect(item['id']).toBe('https://example.org/note');
    expect(item['tags']).toEqual(['notes']);
    expect(item['authors']).toEqual([{ name: 'Ada Lovelace' }]);
    expect(item['attachments']).toHaveLength(1);
  });

  it('rejects invalid documents', () => {
    const feed = new Feed();
    feed
      .setTitle('Feed')
      .setDescription('About')
      .setLink('https://example.org/')
      .setFeedUrl('https://example.org/feed.json')
      .setNextUrl('https://example.org/feed.json');
    expect(() => feed.toJSONFeed()).toThrow('next_url');

    feed.setNextUrl('https://example.org/page/2');
    feed.addItem({ title: 'Missing', description: '', link: '' });
    expect(() => feed.toJSONFeed()).toThrow('item id is required');
  });

  it('rejects missing content, duplicate ids, and incomplete hubs', () => {
    const missing = new Feed();
    missing.setTitle('Feed').setDescription('About').setLink('https://example.org/');
    missing.addItem({ title: 'Empty', description: '', link: 'https://example.org/1', guid: '1' });
    expect(() => missing.toJSONFeed()).toThrow('content_html or content_text');

    const duplicate = new Feed();
    duplicate.setTitle('Feed').setDescription('About').setLink('https://example.org/');
    duplicate.addItem({
      title: 'One',
      description: 'One',
      link: 'https://example.org/1',
      guid: 'same',
    });
    duplicate.addItem({
      title: 'Two',
      description: 'Two',
      link: 'https://example.org/2',
      guid: 'same',
    });
    expect(() => duplicate.toJSONFeed()).toThrow('item id must be unique');

    const hub = new Feed();
    hub.setTitle('Feed').setDescription('About').setLink('https://example.org/');
    hub.setHubs([{ type: 'WebSub', url: '' }]);
    hub.addItem({ title: 'One', description: 'One', link: 'https://example.org/1' });
    expect(() => hub.toJSONFeed()).toThrow('hub type and url');
  });

  it('pretty-prints when requested and keeps explicit HTML', () => {
    const feed = new Feed({ prettyPrint: true });
    feed.setTitle('Feed').setDescription('About').setLink('https://example.org/');
    feed.addItem({
      title: 'Post',
      description: 'unused',
      contentHtml: '<p>Body</p>',
      link: 'https://example.org/post',
      pubdate: 'not-a-date',
    });

    const body = feed.toJSONFeed();
    expect(body).toContain('\n');
    const item = (JSON.parse(body) as { items: Array<Record<string, unknown>> }).items[0]!;
    expect(item['content_html']).toBe('<p>Body</p>');
    expect(item['content_text']).toBeUndefined();
    expect(item['date_published']).toBeUndefined();
  });
});
