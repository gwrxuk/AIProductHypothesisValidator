const { z } = require("zod");

const metricSchema = z.object({
  name: z.string().min(1).max(120),
  baseline: z.number().finite().optional(),
  current: z.number().finite().optional(),
  target: z.number().finite().optional(),
  unit: z.string().min(1).max(30).optional()
});

const analyzeRequestSchema = z.object({
  hypothesis: z.string().min(10).max(5000),
  evidence: z.array(z.string().min(3).max(5000)).min(1).max(200),
  metrics: z.array(metricSchema).max(100).optional(),
  decision_options: z.array(z.string().min(3).max(500)).max(30).optional(),
  context: z.string().max(8000).optional()
});

const analysisResultSchema = z.object({
  verdict: z.enum(["support", "mixed", "not_supported"]),
  confidence: z.number().min(0).max(100),
  key_signals: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  recommended_decision: z.string().min(1),
  next_experiments: z.array(z.string()).default([]),
  analysis_automation_opportunities: z.array(z.string()).default([])
});

function formatZodError(err) {
  return err.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message
  }));
}

module.exports = {
  analyzeRequestSchema,
  analysisResultSchema,
  formatZodError
};
