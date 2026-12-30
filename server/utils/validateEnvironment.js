const REQUIRED_ENVIRONMENT_VARIABLES = ["MONGODB_URI", "JWT_SECRET"];

function validateEnvironment(env = process.env) {
  const errors = REQUIRED_ENVIRONMENT_VARIABLES
    .filter((name) => !String(env[name] || "").trim())
    .map((name) => `${name} must be configured.`);

  if (String(env.NODE_ENV || "").toLowerCase() === "production") {
    if (String(env.JWT_SECRET || "").length < 32) {
      errors.push("JWT_SECRET must contain at least 32 characters in production.");
    }

    const origins = String(env.CLIENT_ORIGIN || "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);

    if (origins.length === 0) {
      errors.push("CLIENT_ORIGIN must contain at least one HTTPS frontend origin in production.");
    } else {
      for (const origin of origins) {
        try {
          const parsed = new URL(origin);
          if (parsed.protocol !== "https:" || parsed.origin !== origin) {
            errors.push("Every CLIENT_ORIGIN entry must be an HTTPS origin without a path.");
            break;
          }
        } catch {
          errors.push("Every CLIENT_ORIGIN entry must be a valid HTTPS origin.");
          break;
        }
      }
    }
  }

  const vapidNames = ["VAPID_SUBJECT", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"];
  const configuredVapidCount = vapidNames.filter((name) => String(env[name] || "").trim()).length;
  if (configuredVapidCount !== 0 && configuredVapidCount !== vapidNames.length) {
    errors.push("VAPID_SUBJECT, VAPID_PUBLIC_KEY, and VAPID_PRIVATE_KEY must be configured together.");
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration: ${errors.join(" ")}`);
  }

  return true;
}

module.exports = { validateEnvironment, REQUIRED_ENVIRONMENT_VARIABLES };
