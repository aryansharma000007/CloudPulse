import { db } from "../db/database.js";
import { Metric } from "../models/Metric.js";
import { Alert } from "../models/Alert.js";
import { AnomalyDetector } from "./anomalyDetector.js";
import { FinOpsCostEngine } from "./finopsCostEngine.js";

/**
 * CloudPulse Multi-Instance Telemetry Simulator
 * Generates realistic real-time telemetry for multi-instance AWS cloud architectures.
 */
export class CloudSimulator {
  static timer = null;
  static state = {
    batchMemoryLeak: 45.0, // Crawls upward over time to demo prediction
    tickCount: 0
  };

  static start(intervalMs = 5000) {
    if (this.timer) return;

    console.log("☁ Starting CloudPulse Cloud Telemetry Simulator (5s interval)...");
    
    // Seed initial historical readings if empty
    this.seedHistoricalTelemetry();

    this.timer = setInterval(() => {
      this.tick();
    }, intervalMs);
  }

  static stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  static tick() {
    this.state.tickCount++;

    // Crawl memory leak for batch processor
    this.state.batchMemoryLeak += 0.4;
    if (this.state.batchMemoryLeak > 96) this.state.batchMemoryLeak = 45; // Reset loop

    const instances = db.prepare("SELECT * FROM instances").all();

    for (const inst of instances) {
      const metric = this.generateMetricsForInstance(inst);
      Metric.record(inst.instance_id, metric);

      // Check threshold alert
      const settings = Alert.getSettings(inst.user_id);
      Alert.triggerOrUpdate(
        inst.user_id,
        inst.instance_id,
        "cpu",
        metric.cpu_percent,
        settings.cpu_threshold,
        "CPU Utilization"
      );

      // Check anomaly detection
      const recentHistory = db.prepare(`
        SELECT cpu_percent FROM metrics 
        WHERE instance_id = ? ORDER BY id DESC LIMIT 30
      `).all(inst.instance_id).map(r => r.cpu_percent);

      const anomalyReport = AnomalyDetector.analyze(
        recentHistory.reverse(),
        metric.cpu_percent,
        settings.cpu_threshold
      );

      if (anomalyReport.isAnomaly) {
        Alert.triggerAnomalyAlert(
          inst.user_id,
          inst.instance_id,
          "cpu_anomaly",
          metric.cpu_percent,
          anomalyReport.baselineMean,
          anomalyReport.zScore,
          anomalyReport.reason
        );
      }
    }

    // Refresh FinOps cost recommendations every 6 ticks (30 seconds)
    if (this.state.tickCount % 6 === 0) {
      const users = db.prepare("SELECT id FROM users").all();
      for (const u of users) {
        FinOpsCostEngine.evaluate(u.id);
      }
    }
  }

  static generateMetricsForInstance(inst) {
    const time = Date.now() / 1000;
    const jitter = (Math.random() - 0.5) * 4;

    switch (inst.name) {
      case "web-prod-01": {
        // High traffic production, sine wave diurnal curve
        const base = 55 + Math.sin(time / 60) * 15;
        const cpu = Math.min(95, Math.max(10, base + jitter));
        return {
          cpu_percent: Number(cpu.toFixed(1)),
          memory_percent: Number((62 + jitter * 0.5).toFixed(1)),
          disk_percent: 48.5,
          network_sent_mb: Number((120 + Math.random() * 40).toFixed(1)),
          network_received_mb: Number((85 + Math.random() * 30).toFixed(1))
        };
      }

      case "db-primary": {
        // High memory database, steady RAM, bursty I/O
        return {
          cpu_percent: Number((32 + jitter * 2).toFixed(1)),
          memory_percent: Number((72.4 + (Math.random() - 0.5)).toFixed(1)),
          disk_percent: 68.2,
          network_sent_mb: Number((45 + Math.random() * 15).toFixed(1)),
          network_received_mb: Number((95 + Math.random() * 25).toFixed(1))
        };
      }

      case "analytics-worker": {
        // OVER-PROVISIONED compute (c5.xlarge running at only 6% CPU)
        const cpu = Math.max(1.5, Math.min(12, 6.2 + jitter * 0.8));
        return {
          cpu_percent: Number(cpu.toFixed(1)),
          memory_percent: 18.4,
          disk_percent: 22.1,
          network_sent_mb: 8.2,
          network_received_mb: 12.5
        };
      }

      case "dev-sandbox": {
        // IDLE ZOMBIE instance (t2.nano running at 1% CPU)
        const cpu = Math.max(0.5, Math.min(4, 1.8 + (Math.random() - 0.5) * 0.5));
        return {
          cpu_percent: Number(cpu.toFixed(1)),
          memory_percent: 12.0,
          disk_percent: 15.0,
          network_sent_mb: 0.8,
          network_received_mb: 1.2
        };
      }

      case "batch-processor": {
        // Memory leak demonstration instance
        return {
          cpu_percent: Number((45 + jitter * 1.5).toFixed(1)),
          memory_percent: Number(this.state.batchMemoryLeak.toFixed(1)),
          disk_percent: 54.0,
          network_sent_mb: 35.0,
          network_received_mb: 28.0
        };
      }

      default: {
        // API Gateway / standard instance
        return {
          cpu_percent: Number((24 + jitter).toFixed(1)),
          memory_percent: 36.5,
          disk_percent: 31.0,
          network_sent_mb: 50.0,
          network_received_mb: 48.0
        };
      }
    }
  }

  static seedHistoricalTelemetry() {
    const instances = db.prepare("SELECT * FROM instances").all();
    for (const inst of instances) {
      const count = db.prepare("SELECT COUNT(*) as c FROM metrics WHERE instance_id = ?").get(inst.instance_id).c;
      if (count < 20) {
        // Pre-populate 25 chronological samples
        for (let i = 24; i >= 0; i--) {
          const metric = this.generateMetricsForInstance(inst);
          Metric.record(inst.instance_id, metric);
        }
      }
    }
  }
}
