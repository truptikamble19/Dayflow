const MAX_TRUSTED_PROXY_HOPS = 10;

function getTrustedProxyHops(value) {
  if (value === undefined || value === null || value === "") return 0;
  if (typeof value !== "string" || !/^[0-9]+$/.test(value)) {
    throw new Error("TRUST_PROXY_HOPS must be a whole number between 0 and 10.");
  }

  const hops = Number(value);
  if (!Number.isSafeInteger(hops) || hops < 0 || hops > MAX_TRUSTED_PROXY_HOPS) {
    throw new Error("TRUST_PROXY_HOPS must be a whole number between 0 and 10.");
  }

  return hops;
}

module.exports = { getTrustedProxyHops, MAX_TRUSTED_PROXY_HOPS };
