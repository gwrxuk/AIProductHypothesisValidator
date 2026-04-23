const { HttpError } = require("./errors");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJson(text) {
  if (!text || typeof text !== "string") {
    throw new HttpError(502, "Model returned empty output.");
  }

  const trimmed = text.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return JSON.parse(trimmed);
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new HttpError(502, "Model output does not contain valid JSON.");
  }

  return JSON.parse(trimmed.slice(start, end + 1));
}

function buildPrompt(payload) {
  return [
    "You are a rigorous product strategy analyst.",
    "Evaluate whether evidence supports the hypothesis and recommend a decision.",
    "Return strict JSON only. No markdown.",
    "",
    "JSON schema:",
    "{",
    '  "verdict": "support" | "mixed" | "not_supported",',
    '  "confidence": number 0-100,',
    '  "key_signals": string[],',
    '  "risks": string[],',
    '  "recommended_decision": string,',
    '  "next_experiments": string[],',
    '  "analysis_automation_opportunities": string[]',
    "}",
    "",
    "Input:",
    JSON.stringify(payload, null, 2)
  ].join("\n");
}

function createOpenAIClient(config, logger) {
  async function analyze(payload) {
    if (!config.OPENAI_API_KEY) {
      throw new HttpError(503, "AI provider is not configured (missing OPENAI_API_KEY).");
    }

    const maxAttempts = Math.max(1, config.OPENAI_MAX_RETRIES + 1);
    let attempt = 0;
    let lastError;

    while (attempt < maxAttempts) {
      attempt += 1;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), config.OPENAI_TIMEOUT_MS);

      try {
        const response = await fetch(`${config.OPENAI_BASE_URL}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.OPENAI_API_KEY}`
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: config.OPENAI_MODEL,
            temperature: 0.1,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content:
                  "You are concise, empirical, and conservative with claims. Always respond with valid JSON."
              },
              {
                role: "user",
                content: buildPrompt(payload)
              }
            ]
          })
        });

        if (!response.ok) {
          const body = await response.text();
          const retriable = response.status >= 429 || response.status >= 500;
          if (retriable && attempt < maxAttempts) {
            await sleep(300 * attempt);
            continue;
          }
          throw new HttpError(502, "AI provider returned an error.", {
            status: response.status,
            body
          });
        }

        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;
        return extractJson(content);
      } catch (error) {
        lastError = error;

        if (error.name === "AbortError") {
          lastError = new HttpError(504, "AI provider request timed out.");
        }

        if (attempt < maxAttempts) {
          logger.warn({ err: error, attempt }, "Retrying AI provider request");
          await sleep(300 * attempt);
          continue;
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }

    throw lastError instanceof HttpError
      ? lastError
      : new HttpError(502, "Failed to call AI provider.");
  }

  return { analyze };
}

module.exports = { createOpenAIClient };
