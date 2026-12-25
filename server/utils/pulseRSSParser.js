function decodeXML(value = "") {
  const decodeEntity = (entity) => {
    const namedEntities = {
      amp: "&",
      quot: '"',
      apos: "'",
      lt: "<",
      gt: ">"
    };

    if (Object.prototype.hasOwnProperty.call(namedEntities, entity)) {
      return namedEntities[entity];
    }

    const decimal = entity.match(/^#(\d+)$/);
    const hexadecimal = entity.match(/^#x([\da-f]+)$/i);
    if (!decimal && !hexadecimal) return "&" + entity + ";";

    const codePoint = decimal
      ? Number(decimal[1])
      : parseInt(hexadecimal[1], 16);

    if (
      !Number.isInteger(codePoint) ||
      codePoint < 0 ||
      codePoint > 0x10FFFF ||
      (codePoint >= 0xD800 && codePoint <= 0xDFFF)
    ) return "\uFFFD";

    return String.fromCodePoint(codePoint);
  };

  // XML entities are not interpreted inside CDATA sections. Process both
  // constructs in one pass so entity-like text in CDATA remains untouched.
  return String(value).replace(
    /<!\[CDATA\[([\s\S]*?)\]\]>|&([^;\s]+);/g,
    (match, cdata, entity) => cdata !== undefined ? cdata : decodeEntity(entity)
  );
}

function stripMarkup(value = "") {
  return decodeXML(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Supports RSS item records and Atom entry records, including namespaced tags.
function isSafeArticleLink(value = "") {
  try {
    const url = new URL(String(value).trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function parseRSS(xml = "", category = "General News") {
  const records = [
    ...String(xml).matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)
  ];

  const readTag = (record, names) => {
    for (const name of names) {
      const match = record.match(
        new RegExp("<(?:[\\w.-]+:)?" + name + "\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?" + name + "\\s*>", "i")
      );
      if (match) return match[1].trim();
    }
    return "";
  };

  return records.map(([, recordType, record]) => {
    const title = stripMarkup(readTag(record, ["title"]));
    const linkElements = [...record.matchAll(/<(?:[\w.-]+:)?link\b([^>]*)\/?\s*>/gi)];
    const preferredLink = linkElements.find(([, attrs]) => {
      const rel = attrs.match(/\brel=["']([^"']+)["']/i)?.[1];
      // Atom permits the registered relation IRI as well as the short token.
      return !rel || /^(?:alternate|https?:\/\/www\.iana\.org\/assignments\/relation\/alternate)$/i.test(rel);
    });
    const href = preferredLink?.[1]?.match(/\bhref=["']([^"']+)["']/i)?.[1];
    const rssLink = readTag(record, ["link"]);
    const link = href ? decodeXML(href) : stripMarkup(rssLink);
    const description = stripMarkup(
      readTag(record, ["description", "summary", "content:encoded", "content"])
    );
    const publishedAt = stripMarkup(
      readTag(record, ["pubDate", "published", "updated", "date", "dc:date"])
    );
    const source = stripMarkup(readTag(record, ["source", "author", "name"]));

    if (!title || !isSafeArticleLink(link)) return null;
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
