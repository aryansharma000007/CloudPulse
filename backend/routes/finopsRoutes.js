import express from "express";
import { requireAuth } from "./authRoutes.js";
import { FinOpsCostEngine } from "../engine/finopsCostEngine.js";
import { NotificationEngine } from "../engine/notificationEngine.js";

const router = express.Router();

// FinOps Executive Overview
router.get("/finops/overview", requireAuth, (req, res) => {
  const overview = FinOpsCostEngine.evaluate(req.user.id);
  const budget = FinOpsCostEngine.getBudgetStatus(req.user.id);
  return res.json({ ...overview, budget });
});

// Rightsizing & Idle Recommendations Ledger
router.get("/finops/recommendations", requireAuth, (req, res) => {
  const recommendations = FinOpsCostEngine.getRecommendations(req.user.id);
  return res.json({ recommendations, count: recommendations.length });
});

// Execute Auto-Remediation on a recommendation
router.post("/finops/recommendations/:id/execute", requireAuth, async (req, res) => {
  try {
    const result = await FinOpsCostEngine.executeRightsizing(req.user.id, parseInt(req.params.id));
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// FinOps Remediation Audit Logs
router.get("/finops/audit-logs", requireAuth, (req, res) => {
  const logs = FinOpsCostEngine.getAuditLogs(req.user.id);
  return res.json({ logs, count: logs.length });
});

// Cloud Budget Management
router.get("/finops/budget", requireAuth, (req, res) => {
  const budget = FinOpsCostEngine.getBudgetStatus(req.user.id);
  return res.json(budget);
});

router.put("/finops/budget", requireAuth, (req, res) => {
  const { monthly_budget, alert_threshold_percent } = req.body || {};
  const limit = parseFloat(monthly_budget);
  const threshold = parseFloat(alert_threshold_percent);

  if (!Number.isFinite(limit) || limit < 10) {
    return res.status(400).json({ error: "Monthly budget must be at least $10." });
  }

  const updated = FinOpsCostEngine.updateBudget(req.user.id, limit, threshold || 85.0);
  return res.json({ message: "Cloud budget updated successfully.", budget: updated });
});

// Webhook Notifications Settings (Slack / Discord)
router.get("/notifications/settings", requireAuth, (req, res) => {
  const settings = NotificationEngine.getSettings(req.user.id);
  return res.json(settings);
});

router.put("/notifications/settings", requireAuth, (req, res) => {
  const { webhook_url, webhook_type, notify_on_anomaly, notify_on_overload, notify_on_remediation } = req.body || {};

  const updated = NotificationEngine.updateSettings(req.user.id, {
    webhook_url: (webhook_url || "").trim(),
    webhook_type: webhook_type || "slack",
    notify_on_anomaly: Boolean(notify_on_anomaly),
    notify_on_overload: Boolean(notify_on_overload),
    notify_on_remediation: Boolean(notify_on_remediation),
  });

  return res.json({ message: "Notification settings saved.", settings: updated });
});

// Send Test Notification
router.post("/notifications/test", requireAuth, async (req, res) => {
  const result = await NotificationEngine.dispatch(req.user.id, "remediation", {
    title: "🔔 CloudPulse Test Alert",
    instanceId: "web-prod-01",
    message: "This is a verified test payload dispatched from your CloudPulse production notification engine.",
    savings: 62.05,
    severity: "INFO"
  });

  if (!result.dispatched) {
    return res.status(400).json({ error: result.reason || result.error || "Failed to dispatch webhook. Check URL." });
  }

  return res.json({ message: "Test notification dispatched successfully!", details: result });
});

export default router;
