function parseNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBoolean(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  return fallback;
}

function loadConfig() {
  return {
    NODE_ENV: process.env.NODE_ENV || "production",
    PORT: parseNumber(process.env.PORT, 3000),
    LOG_LEVEL: process.env.LOG_LEVEL || "info",
    OPENAI_API_KEY: process.env.OPENAI_API_KEY || "",
    OPENAI_BASE_URL: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    OPENAI_MODEL: process.env.OPENAI_MODEL || "gpt-4o-mini",
    OPENAI_TIMEOUT_MS: parseNumber(process.env.OPENAI_TIMEOUT_MS, 15000),
    OPENAI_MAX_RETRIES: parseNumber(process.env.OPENAI_MAX_RETRIES, 2),
    API_AUTH_ENABLED: parseBoolean(process.env.API_AUTH_ENABLED, true),
    API_AUTH_KEY: process.env.API_AUTH_KEY || "",
    RATE_LIMIT_WINDOW_MS: parseNumber(process.env.RATE_LIMIT_WINDOW_MS, 60000),
    RATE_LIMIT_MAX: parseNumber(process.env.RATE_LIMIT_MAX, 60)
  };
}

module.exports = { loadConfig };
