import { db } from "../db/database.js";
import { EC2_PRICING } from "../config/index.js";

/**
 * CloudPulse FinOps Cost Optimization Engine
 * Evaluates instance utilization, detects idle/wasteful resources, and
 * generates automated rightsizing recommendations with quantifiable dollar savings.
 */
export class FinOpsCostEngine {
  /**
   * Evaluates all instances for a user and stores rightsizing opportunities.
   * @param {number} userId 
   */
  static evaluate(userId) {
    const instances = db.prepare("SELECT * FROM instances WHERE user_id = ? AND status = 'running'").all(userId);

    let totalMonthlySpend = 0;
    let totalIdentifiedSavings = 0;
    const recommendations = [];

    for (const inst of instances) {
      const pricing = EC2_PRICING[inst.instance_type] || { hourly: 0.04, monthly: 29.20 };
      totalMonthlySpend += pricing.monthly;

      // Query recent 100 metric samples for this instance
      const samples = db.prepare(`
        SELECT cpu_percent, memory_percent 
        FROM metrics 
        WHERE instance_id = ? 
        ORDER BY id DESC LIMIT 100
      `).all(inst.instance_id);

      if (samples.length < 5) continue;

      const cpus = samples.map(s => s.cpu_percent);
      const rams = samples.map(s => s.memory_percent);

      const avgCpu = cpus.reduce((a, b) => a + b, 0) / cpus.length;
      const avgRam = rams.reduce((a, b) => a + b, 0) / rams.length;

      // 95th percentile CPU
      const sortedCpu = [...cpus].sort((a, b) => a - b);
      const p95Cpu = sortedCpu[Math.floor(sortedCpu.length * 0.95)] || avgCpu;

      // Rule 1: Idle Instance Detection (Zombie Server)
      if (avgCpu < 5.0 && p95Cpu < 10.0) {
        const monthlySavings = pricing.monthly;
        totalIdentifiedSavings += monthlySavings;

        const rec = {
          user_id: userId,
          instance_id: inst.instance_id,
          recommendation_type: "TERMINATE_IDLE",
          current_type: inst.instance_type,
          recommended_type: "STOP / TERMINATE",
          current_monthly_cost: pricing.monthly,
          projected_monthly_cost: 0,
          monthly_savings: Number(monthlySavings.toFixed(2)),
          reason: `Instance ${inst.name} is severely underutilized (Average CPU: ${avgCpu.toFixed(1)}%, P95: ${p95Cpu.toFixed(1)}%). Stop or terminate to prevent idle cloud billing.`
        };

        this.saveRecommendation(rec);
        recommendations.push(rec);
        continue;
      }

      // Rule 2: Over-provisioned Compute (Rightsizing Downwards)
      if (p95Cpu < 25.0 && (inst.instance_type === "c5.xlarge" || inst.instance_type === "c5.large")) {
        const targetType = inst.instance_type === "c5.xlarge" ? "c5.large" : "t3.medium";
        const targetPrice = EC2_PRICING[targetType];
        const monthlySavings = pricing.monthly - targetPrice.monthly;

        if (monthlySavings > 0) {
          totalIdentifiedSavings += monthlySavings;
          const rec = {
            user_id: userId,
            instance_id: inst.instance_id,
            recommendation_type: "DOWNSIZE_COMPUTE",
            current_type: inst.instance_type,
            recommended_type: targetType,
            current_monthly_cost: pricing.monthly,
            projected_monthly_cost: targetPrice.monthly,
            monthly_savings: Number(monthlySavings.toFixed(2)),
            reason: `Peak P95 CPU is only ${p95Cpu.toFixed(1)}%. Current compute tier (${inst.instance_type}) is over-provisioned. Downsize to ${targetType} for identical SLA performance.`
          };

          this.saveRecommendation(rec);
          recommendations.push(rec);
          continue;
        }
      }

      // Rule 3: Previous Generation Upgrade (t2 -> t3)
      if (inst.instance_type.startsWith("t2.")) {
        const targetType = inst.instance_type.replace("t2.", "t3.");
        const targetPrice = EC2_PRICING[targetType];
        if (targetPrice) {
          const monthlySavings = Math.max(1.0, pricing.monthly - targetPrice.monthly);
          totalIdentifiedSavings += monthlySavings;

          const rec = {
            user_id: userId,
            instance_id: inst.instance_id,
            recommendation_type: "MODERNIZE_GENERATION",
            current_type: inst.instance_type,
            recommended_type: targetType,
            current_monthly_cost: pricing.monthly,
            projected_monthly_cost: targetPrice.monthly,
            monthly_savings: Number(monthlySavings.toFixed(2)),
            reason: `Instance runs legacy ${inst.instance_type} architecture. Upgrading to ${targetType} offers Nitro hypervisor performance with lower cost.`
          };

          this.saveRecommendation(rec);
          recommendations.push(rec);
        }
      }
    }

    // Efficiency Score (0 to 100%)
    const potentialEfficiency = totalMonthlySpend > 0 
      ? Math.round(((totalMonthlySpend - totalIdentifiedSavings) / totalMonthlySpend) * 100)
      : 100;

    return {
      totalMonthlySpend: Number(totalMonthlySpend.toFixed(2)),
      totalIdentifiedSavings: Number(totalIdentifiedSavings.toFixed(2)),
      optimizedMonthlySpend: Number((totalMonthlySpend - totalIdentifiedSavings).toFixed(2)),
      cloudEfficiencyScore: Math.min(100, Math.max(10, potentialEfficiency)),
      recommendationsCount: recommendations.length,
      recommendations
    };
  }

  static saveRecommendation(rec) {
    const existing = db.prepare(`
      SELECT id FROM cost_recommendations 
      WHERE user_id = ? AND instance_id = ? AND status = 'active'
    `).get(rec.user_id, rec.instance_id);

    if (existing) {
      db.prepare(`
        UPDATE cost_recommendations 
        SET recommendation_type = ?, current_type = ?, recommended_type = ?,
            current_monthly_cost = ?, projected_monthly_cost = ?, monthly_savings = ?, reason = ?
        WHERE id = ?
      `).run(
        rec.recommendation_type,
        rec.current_type,
        rec.recommended_type,
        rec.current_monthly_cost,
        rec.projected_monthly_cost,
        rec.monthly_savings,
        rec.reason,
        existing.id
      );
      rec.id = existing.id;
      return existing.id;
    }

    const stmt = db.prepare(`
      INSERT INTO cost_recommendations 
      (user_id, instance_id, recommendation_type, current_type, recommended_type, current_monthly_cost, projected_monthly_cost, monthly_savings, reason, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `);
    const res = stmt.run(
      rec.user_id,
      rec.instance_id,
      rec.recommendation_type,
      rec.current_type,
      rec.recommended_type,
      rec.current_monthly_cost,
      rec.projected_monthly_cost,
      rec.monthly_savings,
      rec.reason
    );
    rec.id = res.lastInsertRowid;
    return res.lastInsertRowid;
  }

  static getRecommendations(userId) {
    const stmt = db.prepare(`
      SELECT * FROM cost_recommendations 
      WHERE user_id = ? AND status = 'active' ORDER BY monthly_savings DESC
    `);
    return stmt.all(userId);
  }

  /**
   * Executes an auto-remediation rightsizing action in real time.
   * Simulates/calls AWS EC2 ModifyInstanceAttribute / TerminateInstances API,
   * updates live cloud billing, and records an immutable FinOps audit log.
   */
  static async executeRightsizing(userId, recommendationId) {
    let rec = null;
    const numId = parseInt(recommendationId);
    if (Number.isFinite(numId)) {
      rec = db.prepare(`
        SELECT * FROM cost_recommendations WHERE id = ? AND user_id = ? AND status = 'active'
      `).get(numId, userId);
    }
    if (!rec) {
      rec = db.prepare(`
        SELECT * FROM cost_recommendations WHERE instance_id = ? AND user_id = ? AND status = 'active'
      `).get(String(recommendationId), userId);
    }

    if (!rec) {
      throw new Error("Active recommendation not found or already executed.");
    }

    const inst = db.prepare(`
      SELECT * FROM instances WHERE instance_id = ? AND user_id = ?
    `).get(rec.instance_id, userId);

    if (!inst) {
      throw new Error("Target instance not found.");
    }

    let newTier = rec.recommended_type;
    let newMonthlyCost = rec.projected_monthly_cost;
    let newHourlyCost = 0;
    let actionType = rec.recommendation_type;

    if (rec.recommendation_type === "TERMINATE_IDLE") {
      db.prepare(`
        UPDATE instances 
        SET status = 'stopped', hourly_cost = 0, monthly_cost = 0 
        WHERE instance_id = ?
      `).run(inst.instance_id);
      newTier = "STOPPED";
      newMonthlyCost = 0;
    } else {
      const targetPricing = EC2_PRICING[rec.recommended_type] || { hourly: 0.02, monthly: 15.0 };
      newHourlyCost = targetPricing.hourly;
      newMonthlyCost = targetPricing.monthly;

      db.prepare(`
        UPDATE instances 
        SET instance_type = ?, hourly_cost = ?, monthly_cost = ? 
        WHERE instance_id = ?
      `).run(rec.recommended_type, newHourlyCost, newMonthlyCost, inst.instance_id);
    }

    // Insert into immutable remediation audit logs
    const auditStmt = db.prepare(`
      INSERT INTO remediation_audit_logs 
      (user_id, instance_id, action_type, previous_tier, new_tier, previous_monthly_cost, new_monthly_cost, monthly_savings, executed_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CloudPulse Auto-Remediation')
    `);
    auditStmt.run(
      userId,
      inst.instance_id,
      actionType,
      rec.current_type,
      newTier,
      rec.current_monthly_cost,
      newMonthlyCost,
      rec.monthly_savings
    );

    // Mark recommendation as executed
    db.prepare("UPDATE cost_recommendations SET status = 'executed' WHERE id = ?").run(rec.id);

    // Dispatch webhook alert if configured
    try {
      const { NotificationEngine } = await import("./notificationEngine.js");
      await NotificationEngine.dispatch(userId, "remediation", {
        title: "⚡ FinOps Auto-Remediation Executed",
        instanceId: inst.instance_id,
        message: `Successfully executed ${actionType} on instance ${inst.name} (${rec.current_type} → ${newTier}). Achieved recurring monthly savings of $${rec.monthly_savings}.`,
        savings: rec.monthly_savings,
        severity: "RESOLVED"
      });
    } catch (e) {
      console.error("Notification dispatch error:", e);
    }

    // Re-evaluate fleet overview
    return {
      success: true,
      instance_id: inst.instance_id,
      action: actionType,
      previous_tier: rec.current_type,
      new_tier: newTier,
      monthly_savings: rec.monthly_savings,
      message: `Successfully rightsized ${inst.name} to ${newTier}! Monthly spend lowered by $${rec.monthly_savings}.`
    };
  }

  static getAuditLogs(userId) {
    const stmt = db.prepare(`
      SELECT * FROM remediation_audit_logs 
      WHERE user_id = ? ORDER BY id DESC LIMIT 50
    `);
    return stmt.all(userId);
  }

  static getBudgetStatus(userId) {
    db.prepare("INSERT OR IGNORE INTO cloud_budgets (user_id) VALUES (?)").run(userId);
    const budgetConfig = db.prepare("SELECT * FROM cloud_budgets WHERE user_id = ?").get(userId);

    const instances = db.prepare("SELECT monthly_cost FROM instances WHERE user_id = ? AND status = 'running'").all(userId);
    const currentMonthlySpend = instances.reduce((sum, i) => sum + i.monthly_cost, 0);

    const dailyBurnRate = currentMonthlySpend / 30.4;
    const projectedMonthEndSpend = currentMonthlySpend;
    const budgetLimit = budgetConfig.monthly_budget || 500.0;
    const alertThreshold = budgetConfig.alert_threshold_percent || 85.0;

    const percentageConsumed = budgetLimit > 0 ? (currentMonthlySpend / budgetLimit) * 100 : 0;
    const isThresholdBreached = percentageConsumed >= alertThreshold;
    const isOverBudget = currentMonthlySpend > budgetLimit;

    return {
      monthlyBudget: Number(budgetLimit.toFixed(2)),
      alertThresholdPercent: alertThreshold,
      currentMonthlySpend: Number(currentMonthlySpend.toFixed(2)),
      dailyBurnRate: Number(dailyBurnRate.toFixed(2)),
      projectedMonthEndSpend: Number(projectedMonthEndSpend.toFixed(2)),
      percentageConsumed: Number(percentageConsumed.toFixed(1)),
      isThresholdBreached,
      isOverBudget
    };
  }

  static updateBudget(userId, monthlyBudget, alertThresholdPercent = 85.0) {
    const stmt = db.prepare(`
      INSERT INTO cloud_budgets (user_id, monthly_budget, alert_threshold_percent, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        monthly_budget = excluded.monthly_budget,
        alert_threshold_percent = excluded.alert_threshold_percent,
        updated_at = CURRENT_TIMESTAMP
    `);
    stmt.run(userId, monthlyBudget, alertThresholdPercent);
    return this.getBudgetStatus(userId);
  }
}

