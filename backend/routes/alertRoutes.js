import express from "express";
import { requireAuth } from "./authRoutes.js";
import { Alert } from "../models/Alert.js";

const router = express.Router();

router.get("/alerts", requireAuth, (req, res) => {
  const status = req.query.status || "all";
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 100));

  const result = Alert.getAlerts(req.user.id, status, limit);
  return res.json(result);
});

router.get("/alerts/settings", requireAuth, (req, res) => {
  const settings = Alert.getSettings(req.user.id);
  return res.json(settings);
});

router.put("/alerts/settings", requireAuth, (req, res) => {
  const { cpu_threshold, memory_threshold, disk_threshold } = req.body || {};

  const fields = { cpu_threshold, memory_threshold, disk_threshold };
  for (const [key, val] of Object.entries(fields)) {
    const num = Number(val);
    if (!Number.isFinite(num) || num < 1 || num > 100) {
      return res.status(400).json({ error: `${key.replace("_", " ")} must be between 1 and 100.` });
    }
  }

  const updated = Alert.updateSettings(req.user.id, {
    cpu_threshold: Number(cpu_threshold),
    memory_threshold: Number(memory_threshold),
    disk_threshold: Number(disk_threshold),
  });

  return res.json({ message: "Alert thresholds saved successfully.", settings: updated });
});

export default router;
