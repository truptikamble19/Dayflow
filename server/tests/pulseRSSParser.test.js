const test = require("node:test");
const assert = require("node:assert/strict");
const { decodeXML, parseRSS, stripMarkup } = require("../utils/pulseRSSParser");

test("parses RSS items, CDATA, HTML descriptions and source names", () => {
  const xml = `<?xml version="1.0"?>
    <rss version="2.0"><channel><item>
      <title><![CDATA[AI &amp; research internship]]></title>
      <link>https://example.org/internship</link>
      <description><![CDATA[<p>Applications <strong>open</strong> now.</p>]]></description>
      <pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate>
      <source>Example Institute</source>
    </item></channel></rss>`;

  const [item] = parseRSS(xml, "Student Opportunities");
  assert.equal(item.title, "AI &amp; research internship");
  assert.equal(item.link, "https://example.org/internship");
  assert.equal(item.description, "Applications open now.");
  assert.equal(item.publishedAt, "Tue, 22 Dec 2026 10:00:00 GMT");
  assert.equal(item.source, "Example Institute");
  assert.equal(item.category, "Student Opportunities");
});

test("parses Atom entries and chooses alternate link after self link", () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Research fellowship</title>
      <link rel="self" href="https://example.org/api/entry/1"/>
      <link rel="alternate" type="text/html" href="https://example.org/fellowship?a=1&amp;b=2"/>
      <summary>Applications are open for researchers.</summary>
      <updated>2026-12-22T10:00:00Z</updated>
      <author><name>Research Council</name></author>
    </entry>
  </feed>`;

  const [item] = parseRSS(xml, "Research & Innovation");
  assert.equal(item.title, "Research fellowship");
  assert.equal(item.link, "https://example.org/fellowship?a=1&b=2");
  assert.equal(item.description, "Applications are open for researchers.");
  assert.equal(item.publishedAt, "2026-12-22T10:00:00Z");
  assert.equal(item.source, "Research Council");
});

test("recognizes the Atom registered alternate relation IRI", () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Atom fellowship</title>
      <link rel="self" href="https://example.org/api/entry/2"/>
      <link rel="http://www.iana.org/assignments/relation/alternate" type="text/html" href="https://example.org/fellowship/2"/>
      <summary>Applications are open.</summary>
    </entry>
  </feed>`;

  const [item] = parseRSS(xml);
  assert.equal(item.link, "https://example.org/fellowship/2");
});

test("rejects RSS and Atom article links with unsafe URL schemes", () => {
  const xml = `<rss><channel>
    <item><title>JavaScript URL</title><link>javascript:alert(1)</link></item>
    <item><title>Data URL</title><link>data:text/html,unsafe</link></item>
    <item><title>FTP URL</title><link>ftp://example.org/article</link></item>
    <item><title>Safe HTTP URL</title><link>http://example.org/article</link></item>
    <item><title>Safe HTTPS URL</title><link>https://example.org/article</link></item>
  </channel></rss>`;

  const items = parseRSS(xml);
  assert.deepEqual(items.map((item) => item.link), [
    "http://example.org/article",
    "https://example.org/article"
  ]);
});

test("rejects unsafe Atom href values while preserving safe alternate links", () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Unsafe Atom link</title>
      <link rel="alternate" href="javascript:alert(1)"/>
    </entry>
    <entry>
      <title>Safe Atom link</title>
      <link rel="alternate" href="https://example.org/safe"/>
    </entry>
  </feed>`;

  const items = parseRSS(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Safe Atom link");
  assert.equal(items[0].link, "https://example.org/safe");
});

test("decodes entities outside CDATA but preserves literal CDATA content", () => {
  assert.equal(decodeXML("A &amp; <![CDATA[B &amp; C]]> &#169;"), "A & B &amp; C ©");
  assert.equal(stripMarkup("<![CDATA[<p>R&D &amp; science</p>]]>"), "R&D &amp; science");
});

test("decodes named, decimal and hexadecimal XML entities", () => {
  assert.equal(decodeXML("A &amp; B &#169; &#x1F680;"), "A & B © 🚀");
});

test("strips scripts, styles and nested markup from descriptions", () => {
  assert.equal(
    stripMarkup("<p>Useful <b>research</b></p><script>bad()</script><style>.x{}</style>"),
    "Useful research"
  );
});

test("ignores malformed entries without a title or usable link", () => {
  const xml = `<rss><channel>
    <item><title>Missing link</title></item>
    <item><link>https://example.org/no-title</link></item>
    <item><title>Valid item</title><link>https://example.org/valid</link></item>
  </channel></rss>`;
  const items = parseRSS(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Valid item");
});

test("decodes entities once and safely replaces invalid numeric code points", () => {
  assert.equal(decodeXML("&amp;lt;"), "&lt;");
  assert.equal(decodeXML("bad &#x110000; and &#55296; values"), "bad \uFFFD and \uFFFD values");
});

test("parses namespaced content and keeps missing publication dates unknown", () => {
  const xml = `<rss xmlns:dc="http://purl.org/dc/elements/1.1/">
    <channel><item>
      <title>Namespaced research update</title>
      <link>https://example.org/namespaced</link>
      <content:encoded><![CDATA[<p>Research details</p>]]></content:encoded>
      <dc:date>2026-12-22T10:00:00Z</dc:date>
    </item><item>
      <title>Undated update</title>
      <link>https://example.org/undated</link>
    </item></channel>
  </rss>`;

  const items = parseRSS(xml);
  assert.equal(items.length, 2);
  assert.equal(items[0].description, "Research details");
  assert.equal(items[0].publishedAt, "2026-12-22T10:00:00Z");
  assert.equal(items[1].publishedAt, null);
});
