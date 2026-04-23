const { analysisResultSchema } = require("./schemas");
const { HttpError } = require("./errors");

function createAnalyzerService(aiClient) {
  async function analyze(payload) {
    const raw = await aiClient.analyze(payload);
    const parsed = analysisResultSchema.safeParse(raw);

    if (!parsed.success) {
      throw new HttpError(502, "AI provider returned invalid analysis schema.", {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message
        }))
      });
    }

    return parsed.data;
  }

  return { analyze };
}

module.exports = { createAnalyzerService };
