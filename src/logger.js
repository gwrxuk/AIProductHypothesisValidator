const pino = require("pino");

function createLogger(config) {
  return pino({
    level: config.LOG_LEVEL,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "OPENAI_API_KEY"
      ],
      remove: true
    },
    base: {
      service: "hypothesis-validator"
    },
    formatters: {
      level(label) {
        return { level: label };
      }
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(config.NODE_ENV === "development"
      ? { transport: { target: "pino-pretty", options: { colorize: true } } }
      : {})
  });
}

module.exports = { createLogger };
