import { db } from "../db/database.js";

export class Metric {
  static record(instanceId, metrics) {
    const stmt = db.prepare(`
      INSERT INTO metrics 
      (instance_id, cpu_percent, memory_percent, disk_percent, network_sent_mb, network_received_mb)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const res = stmt.run(
      instanceId,
      metrics.cpu_percent,
      metrics.memory_percent,
      metrics.disk_percent,
      metrics.network_sent_mb,
      metrics.network_received_mb
    );

    // Prune old samples beyond latest 1000 per instance
    db.prepare(`
      DELETE FROM metrics 
      WHERE instance_id = ? AND id NOT IN (
        SELECT id FROM metrics WHERE instance_id = ? ORDER BY id DESC LIMIT 1000
      )
    `).run(instanceId, instanceId);

    return res.lastInsertRowid;
  }

  static getHistory(instanceId, limit = 60) {
    const stmt = db.prepare(`
      SELECT recorded_at, cpu_percent, memory_percent, disk_percent, network_sent_mb, network_received_mb
      FROM metrics
      WHERE instance_id = ?
      ORDER BY id DESC
      LIMIT ?
    `);
    const rows = stmt.all(instanceId, limit);
    return rows.reverse(); // Return chronological oldest-to-newest for charts
  }

  static getLatest(instanceId) {
    const stmt = db.prepare(`
      SELECT recorded_at, cpu_percent, memory_percent, disk_percent, network_sent_mb, network_received_mb
      FROM metrics
      WHERE instance_id = ?
      ORDER BY id DESC
      LIMIT 1
    `);
    return stmt.get(instanceId);
  }
}
