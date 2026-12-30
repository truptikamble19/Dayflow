const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_SKIP = 10_000;

function parsePaginationQuery(query = {}) {
  const enabled = query.page !== undefined || query.limit !== undefined;
  if (!enabled) return { enabled: false };

  const parsePositiveInteger = (value) => {
    if (typeof value !== "string" || !/^[0-9]+$/.test(value)) return null;
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
  };

  const page = query.page === undefined ? DEFAULT_PAGE : parsePositiveInteger(query.page);
  const limit = query.limit === undefined ? DEFAULT_LIMIT : parsePositiveInteger(query.limit);

  if (page === null || limit === null) {
    return { enabled: true, error: "Page and limit must be positive whole numbers." };
  }
  if (limit > MAX_LIMIT) {
    return { enabled: true, error: `Limit must be no greater than ${MAX_LIMIT}.` };
  }

  const skip = (page - 1) * limit;
  if (!Number.isSafeInteger(skip) || skip > MAX_SKIP) {
    return { enabled: true, error: `Page is too large. Choose a page with an offset of ${MAX_SKIP} or less.` };
  }

  return { enabled: true, page, limit, skip };
}

function buildPagination(page, limit, total) {
  const pages = Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    pages,
    hasNextPage: page < pages,
    hasPreviousPage: page > 1 && pages > 0,
  };
}

module.exports = { parsePaginationQuery, buildPagination, MAX_LIMIT, MAX_SKIP };
