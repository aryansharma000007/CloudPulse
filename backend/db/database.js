import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { CONFIG } from "../config/index.js";

// Ensure database and uploads directory exists
const dbDir = path.dirname(CONFIG.DB_PATH);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
if (!fs.existsSync(CONFIG.UPLOAD_DIR)) fs.mkdirSync(CONFIG.UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(CONFIG.DB_PATH);

// Initialize schema
export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS instances (
      instance_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      instance_type TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'aws',
      region TEXT NOT NULL DEFAULT 'us-east-1',
      status TEXT NOT NULL DEFAULT 'running',
      hourly_cost REAL NOT NULL,
      monthly_cost REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      instance_id TEXT NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      cpu_percent REAL NOT NULL,
      memory_percent REAL NOT NULL,
      disk_percent REAL NOT NULL,
      network_sent_mb REAL NOT NULL,
      network_received_mb REAL NOT NULL,
      FOREIGN KEY (instance_id) REFERENCES instances(instance_id)
    );

    CREATE INDEX IF NOT EXISTS idx_metrics_instance_id
    ON metrics (instance_id, id DESC);

    CREATE TABLE IF NOT EXISTS alert_settings (
      user_id INTEGER PRIMARY KEY,
      cpu_threshold REAL NOT NULL DEFAULT 80,
      memory_threshold REAL NOT NULL DEFAULT 85,
      disk_threshold REAL NOT NULL DEFAULT 90,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      instance_id TEXT,
      metric TEXT NOT NULL,
      value REAL NOT NULL,
      threshold REAL NOT NULL,
      severity TEXT NOT NULL,
      detector TEXT NOT NULL DEFAULT 'threshold',
      status TEXT NOT NULL DEFAULT 'active',
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolved_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_alerts_user_status
    ON alerts (user_id, status, id DESC);

    CREATE TABLE IF NOT EXISTS cost_recommendations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      instance_id TEXT NOT NULL,
      recommendation_type TEXT NOT NULL,
      current_type TEXT NOT NULL,
      recommended_type TEXT NOT NULL,
      current_monthly_cost REAL NOT NULL,
      projected_monthly_cost REAL NOT NULL,
      monthly_savings REAL NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      size INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS remediation_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      instance_id TEXT NOT NULL,
      action_type TEXT NOT NULL,
      previous_tier TEXT NOT NULL,
      new_tier TEXT NOT NULL,
      previous_monthly_cost REAL NOT NULL,
      new_monthly_cost REAL NOT NULL,
      monthly_savings REAL NOT NULL,
      executed_by TEXT NOT NULL DEFAULT 'User Action',
      executed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS cloud_budgets (
      user_id INTEGER PRIMARY KEY,
      monthly_budget REAL NOT NULL DEFAULT 500.0,
      alert_threshold_percent REAL NOT NULL DEFAULT 85.0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS notification_settings (
      user_id INTEGER PRIMARY KEY,
      webhook_url TEXT DEFAULT '',
      webhook_type TEXT DEFAULT 'slack',
      notify_on_anomaly INTEGER DEFAULT 1,
      notify_on_overload INTEGER DEFAULT 1,
      notify_on_remediation INTEGER DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS aws_credentials (
      user_id INTEGER PRIMARY KEY,
      access_key_id TEXT DEFAULT '',
      region TEXT DEFAULT 'us-east-1',
      is_connected INTEGER DEFAULT 0,
      last_synced TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  console.log("✓ CloudPulse Database initialized with full FinOps, Telemetry & SaaS Enterprise schema.");
}
