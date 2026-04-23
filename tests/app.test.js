const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const pino = require("pino");
const { createApp } = require("../src/app");

const config = {
  OPENAI_API_KEY: "test-key",
  API_AUTH_ENABLED: true,
  API_AUTH_KEY: "local-test-api-key",
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX: 100
};

const logger = pino({ level: "silent" });

test("health and readiness endpoints", async () => {
  const analyzerService = { analyze: async () => ({}) };
  const app = createApp({ config, logger, analyzerService });

  const rootRes = await request(app).get("/").expect(200).expect("Content-Type", /html/);
  assert.match(rootRes.text, /Validator Dashboard/);
  await request(app).get("/ui.js").expect(200).expect("Content-Type", /javascript/);
  await request(app).get("/healthz").expect(200);
  await request(app).get("/readyz").expect(200);
});

test("returns 400 when payload is invalid", async () => {
  const analyzerService = { analyze: async () => ({}) };
  const app = createApp({ config, logger, analyzerService });

  const res = await request(app)
    .post("/v1/analyze")
    .set("x-api-key", config.API_AUTH_KEY)
    .send({ hypothesis: "short" })
    .expect(400);
  assert.equal(res.body.error, "Invalid request payload.");
  assert.ok(Array.isArray(res.body.details.issues));
});

test("returns 401 when api key is missing", async () => {
  const analyzerService = { analyze: async () => ({}) };
  const app = createApp({ config, logger, analyzerService });

  await request(app)
    .post("/v1/analyze")
    .send({
      hypothesis: "Reducing onboarding steps improves activation by 20%.",
      evidence: ["Activation improved from 30% to 40% in experiment."]
    })
    .expect(401);
});

test("returns analysis when payload is valid", async () => {
  const analyzerService = {
    analyze: async () => ({
      verdict: "support",
      confidence: 88,
      key_signals: ["A/B test exceeded threshold"],
      risks: ["Small sample"],
      recommended_decision: "Ship to 50% cohort first.",
      next_experiments: ["Validate retention over 4 weeks"],
      analysis_automation_opportunities: ["Automate interview clustering"]
    })
  };
  const app = createApp({ config, logger, analyzerService });

  const payload = {
    hypothesis: "Reducing onboarding steps improves activation by 20%.",
    evidence: ["Activation improved from 30% to 40% in experiment."]
  };

  const res = await request(app)
    .post("/v1/analyze")
    .set("x-api-key", config.API_AUTH_KEY)
    .send(payload)
    .expect(200);
  assert.equal(res.body.analysis.verdict, "support");
  assert.equal(typeof res.body.request_id, "string");
});
