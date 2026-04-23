const crypto = require("node:crypto");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const pinoHttp = require("pino-http");
const { analyzeRequestSchema, formatZodError } = require("./schemas");
const { HttpError } = require("./errors");

const SAMPLE_INPUT = {
  hypothesis:
    "Reducing onboarding steps from 7 to 3 will increase activation by at least 20%.",
  evidence: [
    "User interviews: 34/50 users cited onboarding length as primary friction.",
    "A/B test (14 days): variant activation rate improved from 31% to 39%.",
    "Support tickets about account setup dropped by 26%."
  ],
  metrics: [
    { name: "activation_rate", baseline: 31, current: 39, target: 37 },
    { name: "setup_ticket_volume", baseline: 100, current: 74, target: 80 }
  ],
  decision_options: [
    "Ship simplified onboarding to all users",
    "Run another 2-week experiment with segmented cohorts",
    "Pause and gather more qualitative feedback"
  ],
  context:
    "Mid-stage B2B SaaS. Engineering capacity allows one major roadmap focus this quarter."
};

const ROOT_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Hypothesis Validator Dashboard</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #070b16;
      --panel: #101938;
      --panel-soft: #121d41;
      --line: #2a3b75;
      --text: #e8eeff;
      --muted: #b8c5ed;
      --ok: #59d99e;
      --warn: #ffd166;
      --bad: #ff6b7a;
      --accent: #75b7ff;
      --bubble-user: #19437f;
      --bubble-bot: #1a264f;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: radial-gradient(1300px 650px at 80% -20%, #1d2b64 0%, var(--bg) 60%);
      color: var(--text);
    }
    .container {
      max-width: 1180px;
      margin: 0 auto;
      padding: 1.25rem;
      display: grid;
      grid-template-columns: 1.1fr 1.3fr;
      gap: 1rem;
    }
    .panel {
      background: linear-gradient(180deg, var(--panel) 0%, var(--panel-soft) 100%);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 1rem;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3);
    }
    h1, h2, h3 { margin: 0 0 0.6rem; }
    p { margin: 0 0 0.75rem; color: var(--muted); }
    .status-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem;
      margin-top: 0.75rem;
    }
    .status-pill {
      padding: 0.5rem 0.65rem;
      border-radius: 999px;
      border: 1px solid var(--line);
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.85rem;
      color: var(--muted);
    }
    .dot { width: 8px; height: 8px; border-radius: 999px; background: var(--warn); }
    .dot.ok { background: var(--ok); }
    .dot.bad { background: var(--bad); }
    .endpoint-list { margin: 0.75rem 0 0; padding-left: 1.1rem; }
    .endpoint-list li { margin: 0.45rem 0; }
    code {
      background: #0b1230;
      border: 1px solid #21325f;
      border-radius: 6px;
      padding: 0.1rem 0.35rem;
      color: #9ed2ff;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .field { margin-top: 0.75rem; }
    .label {
      display: block;
      margin-bottom: 0.35rem;
      color: var(--muted);
      font-size: 0.88rem;
    }
    textarea, input {
      width: 100%;
      border-radius: 10px;
      border: 1px solid #2f427b;
      padding: 0.65rem 0.75rem;
      background: #0b1430;
      color: var(--text);
      resize: vertical;
      font: inherit;
    }
    textarea { min-height: 88px; }
    .row { display: flex; gap: 0.55rem; flex-wrap: wrap; margin-top: 0.75rem; }
    button {
      border: 1px solid #2f427b;
      background: #1a2e68;
      color: #ecf3ff;
      border-radius: 9px;
      padding: 0.5rem 0.75rem;
      font-weight: 600;
      cursor: pointer;
    }
    button.secondary { background: #142347; }
    button:disabled { opacity: 0.6; cursor: wait; }
    .chat {
      display: flex;
      flex-direction: column;
      height: calc(100vh - 2.5rem);
      min-height: 620px;
    }
    .chat-log {
      flex: 1;
      overflow: auto;
      border: 1px solid #243665;
      border-radius: 12px;
      padding: 0.9rem;
      background: #0b1330;
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
      margin-bottom: 0.75rem;
    }
    .bubble {
      max-width: 90%;
      border-radius: 12px;
      padding: 0.6rem 0.75rem;
      line-height: 1.4;
      border: 1px solid #2d3f73;
      white-space: pre-wrap;
    }
    .bubble.user { margin-left: auto; background: var(--bubble-user); }
    .bubble.bot { background: var(--bubble-bot); }
    .bubble.system { background: #1b1f33; color: var(--muted); }
    .small { font-size: 0.82rem; color: var(--muted); }
    @media (max-width: 980px) {
      .container { grid-template-columns: 1fr; }
      .chat { height: auto; min-height: 580px; }
    }
  </style>
  <script defer src="/ui.js"></script>
</head>
<body>
  <div class="container">
    <section class="panel">
      <h1>Validator Dashboard</h1>
      <p>Monitor service status and launch interactive product hypothesis analysis.</p>
      <div class="status-grid">
        <div class="status-pill"><span id="health-dot" class="dot"></span><span id="health-text">Checking /healthz...</span></div>
        <div class="status-pill"><span id="ready-dot" class="dot"></span><span id="ready-text">Checking /readyz...</span></div>
      </div>

      <h3 style="margin-top:1rem;">Endpoints</h3>
      <ul class="endpoint-list">
        <li><a href="/healthz"><code>GET /healthz</code></a> liveness</li>
        <li><a href="/readyz"><code>GET /readyz</code></a> readiness</li>
        <li><a href="/sample-input"><code>GET /sample-input</code></a> sample payload</li>
        <li><code>POST /v1/analyze</code> analysis endpoint</li>
      </ul>

      <div class="field">
        <label class="label" for="api-key">API key (optional unless auth enabled)</label>
        <input id="api-key" type="password" placeholder="x-api-key value" />
      </div>
      <div class="field">
        <label class="label" for="evidence-input">Evidence (one line per item)</label>
        <textarea id="evidence-input" placeholder="User interview findings...&#10;A/B test outcomes..."></textarea>
      </div>
      <div class="field">
        <label class="label" for="context-input">Context (optional)</label>
        <textarea id="context-input" placeholder="Business context, constraints, timeline..."></textarea>
      </div>
      <div class="field">
        <label class="label" for="options-input">Decision options (optional, one per line)</label>
        <textarea id="options-input" placeholder="Ship immediately&#10;Run follow-up experiment"></textarea>
      </div>
      <div class="row">
        <button id="load-sample-btn" class="secondary" type="button">Load sample payload</button>
        <button id="clear-chat-btn" class="secondary" type="button">Clear chat</button>
      </div>
    </section>

    <section class="panel chat">
      <h2>Interactive Analysis Chat</h2>
      <p class="small">Type a hypothesis, then send. The assistant uses <code>/v1/analyze</code> and replies with structured guidance.</p>
      <div id="chat-log" class="chat-log"></div>
      <div class="field" style="margin-top:0;">
        <label class="label" for="hypothesis-input">Hypothesis</label>
        <textarea id="hypothesis-input" placeholder="Reducing onboarding steps from 7 to 3 will increase activation by at least 20%."></textarea>
      </div>
      <div class="row">
        <button id="send-btn" type="button">Send for analysis</button>
      </div>
    </section>
  </div>
</body>
</html>`;

const ROOT_JS = `"use strict";

(function () {
  const chatLog = document.getElementById("chat-log");
  const sendBtn = document.getElementById("send-btn");
  const loadSampleBtn = document.getElementById("load-sample-btn");
  const clearChatBtn = document.getElementById("clear-chat-btn");
  const hypothesisInput = document.getElementById("hypothesis-input");
  const evidenceInput = document.getElementById("evidence-input");
  const contextInput = document.getElementById("context-input");
  const optionsInput = document.getElementById("options-input");
  const apiKeyInput = document.getElementById("api-key");
  const healthDot = document.getElementById("health-dot");
  const healthText = document.getElementById("health-text");
  const readyDot = document.getElementById("ready-dot");
  const readyText = document.getElementById("ready-text");

  function addMessage(role, text) {
    const div = document.createElement("div");
    div.className = "bubble " + role;
    div.textContent = text;
    chatLog.appendChild(div);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  function parseLines(value) {
    return value
      .split("\\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  async function loadStatus(path, dotEl, textEl, label) {
    try {
      const res = await fetch(path);
      if (!res.ok) {
        dotEl.className = "dot bad";
        textEl.textContent = label + ": " + res.status + " " + res.statusText;
        return;
      }
      const body = await res.json();
      dotEl.className = "dot ok";
      textEl.textContent = label + ": ok";
      if (body && body.reason) {
        textEl.textContent = label + ": " + body.reason;
      }
    } catch (error) {
      dotEl.className = "dot bad";
      textEl.textContent = label + ": unavailable";
    }
  }

  function formatAnalysis(analysis) {
    const keySignals = (analysis.key_signals || []).map((s) => "- " + s).join("\\n") || "- None";
    const risks = (analysis.risks || []).map((s) => "- " + s).join("\\n") || "- None";
    const nextExperiments = (analysis.next_experiments || []).map((s) => "- " + s).join("\\n") || "- None";
    const automation = (analysis.analysis_automation_opportunities || []).map((s) => "- " + s).join("\\n") || "- None";
    return [
      "Verdict: " + analysis.verdict + " (" + analysis.confidence + "% confidence)",
      "",
      "Recommended decision:",
      analysis.recommended_decision || "No recommendation.",
      "",
      "Key signals:",
      keySignals,
      "",
      "Risks:",
      risks,
      "",
      "Next experiments:",
      nextExperiments,
      "",
      "Automation opportunities:",
      automation
    ].join("\\n");
  }

  async function runAnalysis() {
    const hypothesis = hypothesisInput.value.trim();
    const evidence = parseLines(evidenceInput.value);
    const decisionOptions = parseLines(optionsInput.value);
    const context = contextInput.value.trim();

    if (hypothesis.length < 10) {
      addMessage("system", "Hypothesis must be at least 10 characters.");
      return;
    }
    if (evidence.length === 0) {
      addMessage("system", "Please add at least one evidence line before sending.");
      return;
    }

    const payload = { hypothesis: hypothesis, evidence: evidence };
    if (context) {
      payload.context = context;
    }
    if (decisionOptions.length > 0) {
      payload.decision_options = decisionOptions;
    }

    addMessage("user", hypothesis);
    sendBtn.disabled = true;
    addMessage("system", "Analyzing...");

    try {
      const headers = { "Content-Type": "application/json" };
      const apiKey = apiKeyInput.value.trim();
      if (apiKey) {
        headers["x-api-key"] = apiKey;
      }
      const res = await fetch("/v1/analyze", {
        method: "POST",
        headers: headers,
        body: JSON.stringify(payload)
      });
      const body = await res.json();
      chatLog.lastChild && chatLog.removeChild(chatLog.lastChild);

      if (!res.ok) {
        addMessage("system", "Request failed: " + (body.error || res.statusText));
        return;
      }

      addMessage("bot", formatAnalysis(body.analysis || {}));
    } catch (error) {
      chatLog.lastChild && chatLog.removeChild(chatLog.lastChild);
      addMessage("system", "Request failed: network or server error.");
    } finally {
      sendBtn.disabled = false;
    }
  }

  loadSampleBtn.addEventListener("click", async function () {
    try {
      const res = await fetch("/sample-input");
      const sample = await res.json();
      hypothesisInput.value = sample.hypothesis || "";
      evidenceInput.value = (sample.evidence || []).join("\\n");
      contextInput.value = sample.context || "";
      optionsInput.value = (sample.decision_options || []).join("\\n");
      addMessage("system", "Sample payload loaded.");
    } catch (error) {
      addMessage("system", "Unable to load sample payload.");
    }
  });

  clearChatBtn.addEventListener("click", function () {
    chatLog.innerHTML = "";
    addMessage("system", "Chat cleared.");
  });

  sendBtn.addEventListener("click", runAnalysis);
  hypothesisInput.addEventListener("keydown", function (event) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      runAnalysis();
    }
  });

  addMessage("system", "Dashboard ready. Enter evidence, then send a hypothesis.");
  loadStatus("/healthz", healthDot, healthText, "Health");
  loadStatus("/readyz", readyDot, readyText, "Ready");
})();
`;

function safeEqual(a, b) {
  const aBuffer = Buffer.from(a || "", "utf8");
  const bBuffer = Buffer.from(b || "", "utf8");

  if (aBuffer.length !== bBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(aBuffer, bBuffer);
}

function createApp({ config, logger, analyzerService }) {
  const app = express();

  app.disable("x-powered-by");

  app.use((req, res, next) => {
    req.id = req.headers["x-request-id"] || crypto.randomUUID();
    res.setHeader("x-request-id", req.id);
    next();
  });

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id,
      serializers: {
        req(req) {
          return {
            id: req.id,
            method: req.method,
            url: req.url
          };
        }
      }
    })
  );

  app.use(helmet());
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: "1mb" }));

  app.use(
    rateLimit({
      windowMs: config.RATE_LIMIT_WINDOW_MS,
      max: config.RATE_LIMIT_MAX,
      standardHeaders: true,
      legacyHeaders: false
    })
  );

  app.get("/", (_req, res) => {
    res.type("html").send(ROOT_HTML);
  });

  app.get("/ui.js", (_req, res) => {
    res.type("application/javascript").send(ROOT_JS);
  });

  app.get("/healthz", (_req, res) => {
    res.json({ ok: true, service: "hypothesis-validator" });
  });

  app.get("/readyz", (_req, res) => {
    if (!config.OPENAI_API_KEY) {
      return res.status(503).json({
        ok: false,
        reason: "OPENAI_API_KEY is not configured"
      });
    }
    if (config.API_AUTH_ENABLED && !config.API_AUTH_KEY) {
      return res.status(503).json({
        ok: false,
        reason: "API_AUTH_ENABLED is true but API_AUTH_KEY is not configured"
      });
    }
    return res.json({ ok: true });
  });

  app.get("/sample-input", (_req, res) => {
    res.json(SAMPLE_INPUT);
  });

  app.use("/v1", (req, _res, next) => {
    if (!config.API_AUTH_ENABLED) {
      return next();
    }

    if (!config.API_AUTH_KEY) {
      return next(new HttpError(503, "API auth is enabled but API_AUTH_KEY is not configured."));
    }

    const requestApiKey = req.headers["x-api-key"];
    const isValid = typeof requestApiKey === "string" && safeEqual(requestApiKey, config.API_AUTH_KEY);
    if (!isValid) {
      return next(new HttpError(401, "Unauthorized API key."));
    }

    return next();
  });

  app.post("/v1/analyze", async (req, res, next) => {
    const parsed = analyzeRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      return next(
        new HttpError(400, "Invalid request payload.", {
          issues: formatZodError(parsed.error)
        })
      );
    }

    try {
      const analysis = await analyzerService.analyze(parsed.data);
      return res.json({
        request_id: req.id,
        analysis
      });
    } catch (error) {
      return next(error);
    }
  });

  app.use((req, _res, next) => {
    next(new HttpError(404, `Route not found: ${req.method} ${req.path}`));
  });

  app.use((error, req, res, _next) => {
    const status = error.statusCode || 500;
    const details = error.details || undefined;

    req.log.error(
      {
        err: error,
        requestId: req.id,
        details
      },
      "Request failed"
    );

    res.status(status).json({
      error: error.message || "Internal server error",
      request_id: req.id,
      ...(details ? { details } : {})
    });
  });

  return app;
}

module.exports = { createApp };
