# AI Product Hypothesis Validator

Production-grade Dockerized API for:

- validating whether product evidence supports a hypothesis
- generating decision recommendations with confidence levels
- identifying automation opportunities for recurring analysis

## Production features

- strict request and response schema validation via `zod`
- security middleware (`helmet`, `cors`) and global rate limiting
- structured JSON logging with request IDs via `pino` + `pino-http`
- OpenAI client with timeout control and retry policy
- health (`/healthz`) and readiness (`/readyz`) probes for deployments
- centralized error handling with typed HTTP errors
- automated API tests (`node:test` + `supertest`)
- API key auth for `/v1/*` endpoints (`x-api-key`)
- GitHub Actions CI with Trivy vulnerability scanning

## Build

```bash
docker build -t validation-node .
```

## Run

```bash
docker run --rm -p 3001:3000 \
  -e OPENAI_API_KEY="$OPENAI_API_KEY" \
  -e API_AUTH_KEY="replace-with-strong-random-secret" \
  -e OPENAI_MODEL="gpt-4o-mini" \
  -e LOG_LEVEL="info" \
  validation-node
```

## Endpoints

- `GET /` - dashboard UI with interactive analysis chat
- `GET /healthz` - liveness check
- `GET /readyz` - readiness check (fails if AI provider is not configured)
- `GET /sample-input` - representative request body
- `POST /v1/analyze` - AI-powered hypothesis analysis

`/v1/*` routes require header:

```bash
x-api-key: <API_AUTH_KEY>
```

## Analyze example

```bash
curl -X POST http://localhost:3001/v1/analyze \
  -H "Content-Type: application/json" \
  -H "x-api-key: replace-with-strong-random-secret" \
  -d '{
    "hypothesis": "Reducing onboarding steps from 7 to 3 will increase activation by at least 20%.",
    "evidence": [
      "User interviews: 34/50 users cited onboarding length as primary friction.",
      "A/B test (14 days): variant activation improved from 31% to 39%.",
      "Support tickets about account setup dropped by 26%."
    ],
    "metrics": [
      {"name":"activation_rate","baseline":31,"current":39,"target":37}
    ],
    "decision_options": [
      "Ship simplified onboarding to all users",
      "Run a 2-week segmented experiment",
      "Pause and gather more qualitative feedback"
    ],
    "context": "Mid-stage B2B SaaS. One major roadmap focus this quarter."
  }'
```

## Sample response shape

```json
{
  "request_id": "d7cc9f48-1dc6-42bb-ac23-f747d3f9ee89",
  "analysis": {
    "verdict": "support",
    "confidence": 86,
    "key_signals": ["Activation improved by 8 points in A/B test"],
    "risks": ["Sample may be too small for some segments"],
    "recommended_decision": "Roll out simplified onboarding incrementally and monitor retention.",
    "next_experiments": ["Validate impact by acquisition channel over 4 weeks"],
    "analysis_automation_opportunities": [
      "Automate weekly clustering of interview notes and support ticket topics"
    ]
  }
}
```

## Local test

```bash
npm test
```

## CI and security scans

The repository includes `.github/workflows/ci.yml` that runs:

- dependency install + tests
- Docker image build
- Trivy filesystem and container image scans (HIGH/CRITICAL)
