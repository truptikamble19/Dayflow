
function decodeXML(value = "") {
  return value
    .replace(/<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function stripMarkup(value = "") {
  return decodeXML(value)
    .replace(/<script\\b[^>]*>[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style\\b[^>]*>[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
}

// Supports RSS item records and Atom entry records, including namespaced tags.
function parseRSS(xml = "", category = "General News") {
  const records = [
    ...String(xml).matchAll(/<(item|entry)\\b[^>]*>([\\s\\S]*?)<\\/\\1>/gi)
  ];

  const readTag = (record, names) => {
    for (const name of names) {
      const escapedName = name.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&");
      const match = record.match(
        new RegExp("<(?:[\\\\w.-]+:)?" + escapedName + "\\\\b[^>]*>([\\\\s\\S]*?)</(?:[\\\\w.-]+:)?" + escapedName + "\\\\s*>", "i")
      );
      if (match) return match[1].trim();
    }
    return "";
  };

  return records.map(([, recordType, record]) => {
    const title = stripMarkup(readTag(record, ["title"]));
    const linkElements = [...record.matchAll(/<(?:[\\w.-]+:)?link\\b([^>]*)\\/?\\s*>/gi)];
    const preferredLink = linkElements.find(([, attrs]) => {
      const rel = attrs.match(/\\brel=["']([^"']+)["']/i)?.[1];
      return !rel || rel === "alternate";
    });
    const href = preferredLink?.[1]?.match(/\\bhref=["']([^"']+)["']/i)?.[1];
    const rssLink = readTag(record, ["link"]);
    const link = href ? decodeXML(href) : stripMarkup(rssLink);
    const description = stripMarkup(
      readTag(record, ["description", "summary", "content:encoded", "content"])
    );
    const publishedAt = stripMarkup(
      readTag(record, ["pubDate", "published", "updated", "date", "dc:date"])
    );
    const source = stripMarkup(readTag(record, ["source", "author", "name"]));

    if (!title || !link) return null;
    return {
      title,
      link,
      description: description.slice(0, 300),
      publishedAt: publishedAt || null,
      source: source || (recordType.toLowerCase() === "entry" ? "News source" : "Google News"),
      category
    };
  }).filter(Boolean);
}

module.exports = { decodeXML, stripMarkup, parseRSS };
