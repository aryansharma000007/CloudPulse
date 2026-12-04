import { db } from "../db/database.js";

/**
 * CloudPulse Multi-Channel Webhook Notification Engine
 * Dispatches real-time security, capacity overload, and FinOps alerts to Slack/Discord webhooks.
 */
export class NotificationEngine {
  static getSettings(userId) {
    db.prepare("INSERT OR IGNORE INTO notification_settings (user_id) VALUES (?)").run(userId);
    const stmt = db.prepare("SELECT * FROM notification_settings WHERE user_id = ?");
    return stmt.get(userId);
  }

  static updateSettings(userId, settings) {
    const stmt = db.prepare(`
      INSERT INTO notification_settings 
      (user_id, webhook_url, webhook_type, notify_on_anomaly, notify_on_overload, notify_on_remediation, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        webhook_url = excluded.webhook_url,
        webhook_type = excluded.webhook_type,
        notify_on_anomaly = excluded.notify_on_anomaly,
        notify_on_overload = excluded.notify_on_overload,
        notify_on_remediation = excluded.notify_on_remediation,
        updated_at = CURRENT_TIMESTAMP
    `);
    stmt.run(
      userId,
      settings.webhook_url || "",
      settings.webhook_type || "slack",
      settings.notify_on_anomaly ? 1 : 0,
      settings.notify_on_overload ? 1 : 0,
      settings.notify_on_remediation ? 1 : 0
    );
    return this.getSettings(userId);
  }

  /**
   * Dispatches a webhook message to the user's configured Slack/Discord endpoint.
   * @param {number} userId 
   * @param {string} eventType - "anomaly" | "overload" | "remediation"
   * @param {object} payload - { title, message, instanceId, savings, severity }
   */
  static async dispatch(userId, eventType, payload) {
    const settings = this.getSettings(userId);
    if (!settings || !settings.webhook_url) return { dispatched: false, reason: "No webhook configured" };

    // Check notification preference filters
    if (eventType === "anomaly" && !settings.notify_on_anomaly) return { dispatched: false };
    if (eventType === "overload" && !settings.notify_on_overload) return { dispatched: false };
    if (eventType === "remediation" && !settings.notify_on_remediation) return { dispatched: false };

    try {
      let bodyData = {};

      if (settings.webhook_type === "discord") {
        // Discord Embed Format
        const color = eventType === "remediation" ? 0x55dbb0 : eventType === "overload" ? 0xff6b81 : 0xffbd69;
        bodyData = {
          username: "CloudPulse FinOps Bot",
          embeds: [
            {
              title: payload.title || "CloudPulse System Event",
              description: payload.message,
              color: color,
              fields: [
                { name: "Instance", value: payload.instanceId || "Cloud Cluster", inline: true },
                { name: "Event Type", value: eventType.toUpperCase(), inline: true },
                ...(payload.savings ? [{ name: "Monthly Savings", value: `$${payload.savings}/mo`, inline: true }] : [])
              ],
              footer: { text: "CloudPulse Intelligent Monitoring Platform" },
              timestamp: new Date().toISOString()
            }
          ]
        };
      } else {
        // Slack Webhook Block Format
        bodyData = {
          text: `*[CloudPulse Alert]* ${payload.title || "CloudPulse System Event"}\n${payload.message}`,
          blocks: [
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text: `*☁ CLOUDPULSE FINOPS NOTIFICATION*\n*${payload.title || "System Event"}*\n${payload.message}`
              }
            },
            {
              type: "context",
              elements: [
                { type: "mrkdwn", text: `*Instance:* ${payload.instanceId || "Fleet"}` },
                { type: "mrkdwn", text: `*Severity:* ${payload.severity || "INFO"}` },
                ...(payload.savings ? [{ type: "mrkdwn", text: `*Monthly Savings:* $${payload.savings}/mo` }] : [])
              ]
            }
          ]
        };
      }

      const res = await fetch(settings.webhook_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyData)
      });

      return { dispatched: true, status: res.status };
    } catch (err) {
      console.error("Webhook dispatch failed:", err.message);
      return { dispatched: false, error: err.message };
    }
  }
}
