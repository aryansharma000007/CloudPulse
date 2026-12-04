import { db } from "../db/database.js";
import { EC2_PRICING } from "../config/index.js";

export class Instance {
  static getByUserId(userId) {
    const stmt = db.prepare(`
      SELECT * FROM instances WHERE user_id = ? ORDER BY name ASC
    `);
    return stmt.all(userId);
  }

  static getById(instanceId) {
    const stmt = db.prepare("SELECT * FROM instances WHERE instance_id = ?");
    return stmt.get(instanceId);
  }

  static create(instance) {
    const pricing = EC2_PRICING[instance.instance_type] || { hourly: 0.05, monthly: 36.5 };
    const stmt = db.prepare(`
      INSERT OR REPLACE INTO instances 
      (instance_id, user_id, name, instance_type, provider, region, status, hourly_cost, monthly_cost)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      instance.instance_id,
      instance.user_id,
      instance.name,
      instance.instance_type,
      instance.provider || "aws",
      instance.region || "us-east-1",
      instance.status || "running",
      pricing.hourly,
      pricing.monthly
    );
    return this.getById(instance.instance_id);
  }

  static seedDefaultInstances(userId) {
    const existing = this.getByUserId(userId);
    if (existing.length > 0) return existing;

    const defaultInstances = [
      {
        instance_id: `i-0a${userId}web01`,
        user_id: userId,
        name: "web-prod-01",
        instance_type: "t3.medium",
        region: "us-east-1",
        status: "running"
      },
      {
        instance_id: `i-0b${userId}db01`,
        user_id: userId,
        name: "db-primary",
        instance_type: "r5.large",
        region: "us-east-1",
        status: "running"
      },
      {
        instance_id: `i-0c${userId}worker`,
        user_id: userId,
        name: "analytics-worker",
        instance_type: "c5.xlarge", // Over-provisioned compute node!
        region: "us-east-1",
        status: "running"
      },
      {
        instance_id: `i-0d${userId}sandbox`,
        user_id: userId,
        name: "dev-sandbox",
        instance_type: "t2.nano", // Idle candidate!
        region: "us-east-1",
        status: "running"
      },
      {
        instance_id: `i-0e${userId}batch`,
        user_id: userId,
        name: "batch-processor",
        instance_type: "m5.large", // Trending memory leak!
        region: "us-east-1",
        status: "running"
      },
      {
        instance_id: `i-0f${userId}gw01`,
        user_id: userId,
        name: "api-gateway",
        instance_type: "t3.small",
        region: "us-east-1",
        status: "running"
      }
    ];

    for (const inst of defaultInstances) {
      this.create(inst);
    }

    return this.getByUserId(userId);
  }
}
