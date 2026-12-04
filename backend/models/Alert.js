import { db } from "../db/database.js";

export class Alert {
  static getSettings(userId) {
    db.prepare("INSERT OR IGNORE INTO alert_settings (user_id) VALUES (?)").run(userId);
    const stmt = db.prepare("SELECT * FROM alert_settings WHERE user_id = ?");
    return stmt.get(userId);
  }

  static updateSettings(userId, settings) {
    const stmt = db.prepare(`
      INSERT INTO alert_settings (user_id, cpu_threshold, memory_threshold, disk_threshold, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        cpu_threshold = excluded.cpu_threshold,
        memory_threshold = excluded.memory_threshold,
        disk_threshold = excluded.disk_threshold,
        updated_at = CURRENT_TIMESTAMP
    `);
    stmt.run(userId, settings.cpu_threshold, settings.memory_threshold, settings.disk_threshold);
    return this.getSettings(userId);
  }

  static getAlerts(userId, status = "all", limit = 100) {
    let query = `
      SELECT id, instance_id, metric, value, threshold, severity, detector, status, message, created_at, resolved_at
      FROM alerts WHERE user_id = ?
    `;
    const params = [userId];

    if (status !== "all") {
      query += " AND status = ?";
      params.push(status);
    }

    query += " ORDER BY id DESC LIMIT ?";
    params.push(limit);

    const rows = db.prepare(query).all(...params);

    const counts = db.prepare(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active
      FROM alerts WHERE user_id = ?
    `).get(userId);

    return {
      alerts: rows,
      total: counts.total || 0,
      active: counts.active || 0,
    };
  }

  static triggerOrUpdate(userId, instanceId, metric, value, threshold, label, detector = "threshold") {
    const active = db.prepare(`
      SELECT id FROM alerts 
      WHERE user_id = ? AND instance_id = ? AND metric = ? AND status = 'active'
      ORDER BY id DESC LIMIT 1
    `).get(userId, instanceId, metric);

    // If active alert exists, check recovery buffer (value < threshold - 5)
    if (active) {
      if (value < threshold - 5) {
        db.prepare(`
          UPDATE alerts SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = ?
        `).run(active.id);
      } else {
        const severity = value >= Math.min(100, threshold + 10) ? "critical" : "warning";
        db.prepare(`
          UPDATE alerts 
          SET value = ?, threshold = ?, severity = ?, message = ?
          WHERE id = ?
        `).run(
          value,
          threshold,
          severity,
          `${label} on ${instanceId} is ${value.toFixed(1)}% (Threshold: ${threshold}%).`,
          active.id
        );
      }
      return;
    }

    // Trigger new alert if threshold exceeded
    if (value >= threshold) {
      const severity = value >= Math.min(100, threshold + 10) ? "critical" : "warning";
      db.prepare(`
        INSERT INTO alerts 
        (user_id, instance_id, metric, value, threshold, severity, detector, status, message)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
      `).run(
        userId,
        instanceId,
        metric,
        value,
        threshold,
        severity,
        detector,
        `${label} on ${instanceId} reached ${value.toFixed(1)}%, exceeding threshold of ${threshold}%.`
      );
    }
  }

  static triggerAnomalyAlert(userId, instanceId, metric, value, baseline, zScore, message) {
    const active = db.prepare(`
      SELECT id FROM alerts 
      WHERE user_id = ? AND instance_id = ? AND metric = ? AND detector = 'anomaly' AND status = 'active'
      ORDER BY id DESC LIMIT 1
    `).get(userId, instanceId, metric);

    if (!active) {
      db.prepare(`
        INSERT INTO alerts 
        (user_id, instance_id, metric, value, threshold, severity, detector, status, message)
        VALUES (?, ?, ?, ?, ?, 'critical', 'anomaly', 'active', ?)
      `).run(
        userId,
        instanceId,
        metric,
        value,
        baseline,
        `[ML Anomaly Detector] ${message} (Z-Score: ${zScore.toFixed(2)}, Value: ${value.toFixed(1)}%, Baseline: ${baseline.toFixed(1)}%)`
      );
    }
  }
}
