const { loadConfig } = require("./config");
const { createLogger } = require("./logger");
const { createOpenAIClient } = require("./openaiClient");
const { createAnalyzerService } = require("./analyzerService");
const { createApp } = require("./app");

const config = loadConfig();
const logger = createLogger(config);
const aiClient = createOpenAIClient(config, logger);
const analyzerService = createAnalyzerService(aiClient);
const app = createApp({ config, logger, analyzerService });

const server = app.listen(config.PORT, () => {
  logger.info(
    {
      port: config.PORT,
      nodeEnv: config.NODE_ENV,
      model: config.OPENAI_MODEL
    },
    "Hypothesis validator listening"
  );
});

function shutdown(signal) {
  logger.info({ signal }, "Graceful shutdown started");
  server.close((err) => {
    if (err) {
      logger.error({ err }, "Error while closing server");
      process.exit(1);
    }
    logger.info("Server closed");
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

module.exports = { app };
