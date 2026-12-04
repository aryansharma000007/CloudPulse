import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js";
import { apiRequest } from "../services/api";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend
);

const sections = [
  "Dashboard",
  "Cloud Fleet (EC2)",
  "Overload Predictor",
  "FinOps Cost Optimizer",
  "Historical Analytics",
  "Alert Center",
  "Research Benchmark",
  "Settings & Integrations",
  "My Files",
];

const sectionIcons = ["▦", "☁", "⚡", "💰", "▥", "⚠", "🔬", "⚙", "▤"];

function formatChartTime(value) {
  if (!value) return "";
  let timestamp = String(value).replace(" ", "T");
  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(timestamp)) timestamp += "Z";
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getChartOptions(suffix = "%", max = 100) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { intersect: false, mode: "index" },
    plugins: {
      legend: { labels: { color: "#cbd5e1" } },
      tooltip: {
        callbacks: {
          label: (context) =>
            `${context.dataset.label}: ${context.parsed.y}${suffix}`,
        },
      },
    },
    scales: {
      x: {
        ticks: { color: "#94a3b8", maxTicksLimit: 8, maxRotation: 0 },
        grid: { color: "rgba(148,163,184,.1)" },
      },
      y: {
        beginAtZero: true,
        ...(max !== null ? { max } : {}),
        ticks: {
          color: "#94a3b8",
          callback: (value) => `${value}${suffix}`,
        },
        grid: { color: "rgba(148,163,184,.1)" },
      },
    },
  };
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState("");
  const [section, setSection] = useState("Dashboard");
  const [metrics, setMetrics] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [files, setFiles] = useState([]);
  const [history, setHistory] = useState([]);
  const [instances, setInstances] = useState([]);
  const [selectedInstanceId, setSelectedInstanceId] = useState("");
  const [prediction, setPrediction] = useState(null);
  const [finops, setFinops] = useState(null);
  const [benchmark, setBenchmark] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [webhookSettings, setWebhookSettings] = useState({
    webhook_url: "",
    webhook_type: "slack",
    notify_on_anomaly: true,
    notify_on_overload: true,
    notify_on_remediation: true,
  });
  const [awsStatus, setAwsStatus] = useState({ mode: "HIGH_FIDELITY_SIMULATION", credentials: {} });
  const [awsForm, setAwsForm] = useState({ access_key_id: "", secret_access_key: "", region: "us-east-1" });
  const [budgetForm, setBudgetForm] = useState({ monthly_budget: 500 });
  const [thresholds, setThresholds] = useState({
    cpu_threshold: 80,
    memory_threshold: 85,
    disk_threshold: 90,
  });
  const [toastMessage, setToastMessage] = useState("");
  const [thresholdMessage, setThresholdMessage] = useState("");
  const [alertFilter, setAlertFilter] = useState("all");
  const [remediatingId, setRemediatingId] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    try {
      const [
        me,
        live,
        alertData,
        fileData,
        historyData,
        instanceData,
        finopsData,
        benchData,
        logsData,
        hookData,
        awsData,
      ] = await Promise.all([
        apiRequest("/api/me"),
        apiRequest("/api/monitor"),
        apiRequest("/api/alerts?limit=100"),
        apiRequest("/api/files"),
        apiRequest("/api/monitor/history?limit=30"),
        apiRequest("/api/cloud/instances"),
        apiRequest("/api/finops/overview"),
        apiRequest("/api/research/benchmark"),
        apiRequest("/api/finops/audit-logs").catch(() => ({ logs: [] })),
        apiRequest("/api/notifications/settings").catch(() => ({})),
        apiRequest("/api/cloud/aws/status").catch(() => ({ mode: "HIGH_FIDELITY_SIMULATION" })),
      ]);

      setUser(me.user?.email || "");
      setMetrics(live);
      setAlerts(alertData.alerts || []);
      setFiles(fileData.files || []);
      setHistory(historyData.samples || []);
      setInstances(instanceData.instances || []);
      setFinops(finopsData);
      setBenchmark(benchData);
      setAuditLogs(logsData.logs || []);
      if (finopsData.budget) {
        setBudgetForm({ monthly_budget: finopsData.budget.monthlyBudget });
      }
      if (hookData.webhook_url !== undefined) {
        setWebhookSettings({
          webhook_url: hookData.webhook_url || "",
          webhook_type: hookData.webhook_type || "slack",
          notify_on_anomaly: Boolean(hookData.notify_on_anomaly),
          notify_on_overload: Boolean(hookData.notify_on_overload),
          notify_on_remediation: Boolean(hookData.notify_on_remediation),
        });
      }
      setAwsStatus(awsData);

      if (!selectedInstanceId && instanceData.instances?.length > 0) {
        setSelectedInstanceId(instanceData.instances[0].instance_id);
      }

      setError("");
    } catch (err) {
      if (err.message.includes("401") || err.message.toLowerCase().includes("sign in first")) {
        navigate("/login", { replace: true });
        return;
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [navigate, selectedInstanceId]);

  useEffect(() => {
    loadDashboard();
    const timer = window.setInterval(loadDashboard, 5000);
    return () => window.clearInterval(timer);
  }, [loadDashboard]);

  useEffect(() => {
    if (!selectedInstanceId) return;
    apiRequest(`/api/cloud/instances/${selectedInstanceId}/predict`)
      .then((data) => setPrediction(data))
      .catch((err) => console.error("Error loading prediction:", err));
  }, [selectedInstanceId]);

  useEffect(() => {
    apiRequest("/api/alerts/settings")
      .then((data) => {
        setThresholds({
          cpu_threshold: data.cpu_threshold ?? 80,
          memory_threshold: data.memory_threshold ?? 85,
          disk_threshold: data.disk_threshold ?? 90,
        });
      })
      .catch((err) => console.error("Error loading thresholds:", err));
  }, []);

  async function logout() {
    try {
      await apiRequest("/api/logout", { method: "POST" });
    } finally {
      navigate("/login", { replace: true });
    }
  }

  // 1-Click Auto-Remediation Execution
  async function handleExecuteRemediation(recId) {
    setRemediatingId(recId);
    setToastMessage("");
    try {
      const result = await apiRequest(`/api/finops/recommendations/${recId}/execute`, {
        method: "POST",
      });
      setToastMessage(result.message);
      await loadDashboard();
      window.setTimeout(() => setToastMessage(""), 6000);
    } catch (err) {
      setToastMessage(`Remediation error: ${err.message}`);
    } finally {
      setRemediatingId(null);
    }
  }

  // Save Budget
  async function handleSaveBudget(e) {
    e.preventDefault();
    try {
      const res = await apiRequest("/api/finops/budget", {
        method: "PUT",
        body: JSON.stringify(budgetForm),
      });
      setToastMessage(res.message);
      await loadDashboard();
      window.setTimeout(() => setToastMessage(""), 5000);
    } catch (err) {
      setToastMessage(`Budget error: ${err.message}`);
    }
  }

  // Save Webhook Settings
  async function handleSaveWebhooks(e) {
    e.preventDefault();
    try {
      const res = await apiRequest("/api/notifications/settings", {
        method: "PUT",
        body: JSON.stringify(webhookSettings),
      });
      setToastMessage(res.message);
      window.setTimeout(() => setToastMessage(""), 5000);
    } catch (err) {
      setToastMessage(`Settings error: ${err.message}`);
    }
  }

  // Test Webhook
  async function handleTestWebhook() {
    try {
      const res = await apiRequest("/api/notifications/test", { method: "POST" });
      setToastMessage(res.message);
      window.setTimeout(() => setToastMessage(""), 5000);
    } catch (err) {
      setToastMessage(`Webhook test error: ${err.message}`);
    }
  }

  // Connect AWS Credentials
  async function handleConnectAws(e) {
    e.preventDefault();
    try {
      const res = await apiRequest("/api/cloud/aws/connect", {
        method: "POST",
        body: JSON.stringify(awsForm),
      });
      setToastMessage(res.message);
      await loadDashboard();
      window.setTimeout(() => setToastMessage(""), 5000);
    } catch (err) {
      setToastMessage(`AWS error: ${err.message}`);
    }
  }

  // Disconnect AWS Credentials
  async function handleDisconnectAws() {
    try {
      const res = await apiRequest("/api/cloud/aws/disconnect", { method: "POST" });
      setToastMessage(res.message);
      await loadDashboard();
      window.setTimeout(() => setToastMessage(""), 5000);
    } catch (err) {
      setToastMessage(`Error: ${err.message}`);
    }
  }

  async function saveAlertSettings(event) {
    event.preventDefault();
    setThresholdMessage("Saving thresholds...");

    const payload = {
      cpu_threshold: Number(thresholds.cpu_threshold),
      memory_threshold: Number(thresholds.memory_threshold),
      disk_threshold: Number(thresholds.disk_threshold),
    };

    try {
      const result = await apiRequest("/api/alerts/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setThresholds(result.settings);
      setThresholdMessage("Thresholds saved successfully.");
    } catch (saveError) {
      setThresholdMessage(`Could not save thresholds: ${saveError.message}`);
    }
  }

  const activeAlerts = alerts.filter((alert) => alert.status === "active").length;
  const filteredAlerts = alerts.filter((alert) =>
    alertFilter === "all" ? true : alert.status === alertFilter
  );

  const selectedInstObj = instances.find((i) => i.instance_id === selectedInstanceId) || instances[0];

  return (
    <div className="app-layout">
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="sidebar-brand">☁ CloudPulse</div>
        <p className="sidebar-label">FINOPS & MONITORING</p>
        <nav className="sidebar-nav">
          {sections.map((item, index) => (
            <button
              key={item}
              className={section === item ? "nav-item selected" : "nav-item"}
              onClick={() => setSection(item)}
            >
              <span>{sectionIcons[index]}</span>
              {item}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-user" title={user}>
            Signed in as<br />
            <strong>{user || "CloudPulse user"}</strong>
          </div>
          <button className="logout-button" onClick={logout}>↪ Log out</button>
          <p className="sidebar-version">CloudPulse v2.0 (FinOps & ML)</p>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="dashboard-main">
        <header className="topbar">
          <div>
            <p className="eyebrow">INTELLIGENT CLOUD RESOURCE PLATFORM</p>
            <h1>{section}</h1>
          </div>
          <button className="refresh-button" onClick={loadDashboard}>↻ Refresh Data</button>
        </header>

        {toastMessage && (
          <div className="toast-banner success">
            <span>{toastMessage}</span>
            <button
              onClick={() => setToastMessage("")}
              style={{ background: "transparent", border: 0, color: "inherit", cursor: "pointer" }}
            >
              ✕
            </button>
          </div>
        )}

        {error && <div className="dashboard-error" role="alert">{error}</div>}

        {loading && !metrics ? (
          <div className="panel">Connecting to CloudPulse Telemetry Engine…</div>
        ) : (
          <>
            {/* 1. DASHBOARD OVERVIEW */}
            {section === "Dashboard" && (
              <>
                <div className="welcome-row">
                  <div>
                    <h2>Cloud Infrastructure Executive Overview</h2>
                    <p>Live telemetry and FinOps intelligence across your AWS fleet.</p>
                  </div>
                  <span className="status-pill">
                    ● Mode: {awsStatus.mode === "LIVE_AWS" ? "Live AWS Connected" : "Fleet Simulator Active"}
                  </span>
                </div>

                {/* KPI Strip */}
                <div className="finops-kpi-grid">
                  <article className="finops-card">
                    <p>Total Cloud Spend</p>
                    <strong>${finops?.totalMonthlySpend ?? "0.00"}</strong>
                    <span>Monthly AWS EC2 rate</span>
                  </article>
                  <article className="finops-card savings-highlight">
                    <p>Identified Savings</p>
                    <strong>${finops?.totalIdentifiedSavings ?? "0.00"}</strong>
                    <span>Actionable monthly reduction</span>
                  </article>
                  <article className="finops-card">
                    <p>Cloud Efficiency</p>
                    <strong>{finops?.cloudEfficiencyScore ?? 100}%</strong>
                    <span>Resource utilization ratio</span>
                  </article>
                  <article className="finops-card">
                    <p>Active Alarms</p>
                    <strong style={{ color: activeAlerts > 0 ? "#ff9eaa" : "#8ee7c2" }}>
                      {activeAlerts}
                    </strong>
                    <span>{alerts.length} total events logged</span>
                  </article>
                </div>

                {/* Content Grid */}
                <div className="content-grid">
                  <section className="panel">
                    <h2>Primary Cluster Health</h2>
                    {[
                      ["CPU Utilization", metrics?.cpu_percent],
                      ["Memory Utilization", metrics?.memory_percent],
                      ["Disk Capacity Used", metrics?.disk_percent],
                    ].map(([label, value]) => (
                      <div className="progress-item" key={label}>
                        <div className="progress-heading">
                          <span>{label}</span>
                          <strong>{value ?? "—"}{value != null ? "%" : ""}</strong>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.min(100, Math.max(0, value || 0))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </section>

                  <section className="panel">
                    <h2>Fleet & FinOps Highlights</h2>
                    <div className="summary-row">
                      <span>Monitored EC2 Instances</span>
                      <strong>{instances.length}</strong>
                    </div>
                    <div className="summary-row">
                      <span>Available Rightsizing Actions</span>
                      <strong style={{ color: "#55dbb0" }}>{finops?.recommendationsCount ?? 0}</strong>
                    </div>
                    <div className="summary-row">
                      <span>Daily Burn Rate</span>
                      <strong>${finops?.budget?.dailyBurnRate ?? "0.00"} / day</strong>
                    </div>
                    <div className="summary-row">
                      <span>Remediation Actions Executed</span>
                      <strong>{auditLogs.length} Completed</strong>
                    </div>
                    <p className="muted small" style={{ marginTop: "16px" }}>
                      Navigate to <strong>FinOps Cost Optimizer</strong> to execute one-click rightsizing!
                    </p>
                  </section>
                </div>
              </>
            )}

            {/* 2. CLOUD FLEET (EC2) */}
            {section === "Cloud Fleet (EC2)" && (
              <section className="panel">
                <div className="welcome-row">
                  <div>
                    <h2>Active EC2 Cloud Fleet</h2>
                    <p>Real-time telemetry and predictive risk states across all virtual servers.</p>
                  </div>
                  <span className="status-pill">{instances.length} Instances Monitored</span>
                </div>

                <div className="fleet-grid">
                  {instances.map((inst) => (
                    <article className="fleet-card" key={inst.instance_id}>
                      <div className="fleet-header">
                        <div>
                          <h3>{inst.name}</h3>
                          <span className="instance-type-badge">{inst.instance_type}</span>
                        </div>
                        <span className={`risk-pill ${(inst.riskLevel || "low").toLowerCase()}`}>
                          {inst.riskLevel || "LOW"} RISK
                        </span>
                      </div>

                      <div className="summary-row">
                        <span>Monthly Spend</span>
                        <span className="cost-tag">${inst.monthly_cost} <small>/mo</small></span>
                      </div>

                      <div>
                        <div className="progress-heading">
                          <span>CPU: {inst.latestMetrics?.cpu_percent}%</span>
                          <span>RAM: {inst.latestMetrics?.memory_percent}%</span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${inst.latestMetrics?.cpu_percent || 0}%` }}
                          />
                        </div>
                      </div>

                      <div className="summary-row" style={{ fontSize: "11px", color: "#8192b4" }}>
                        <span>Projected 15m CPU</span>
                        <strong>{inst.projected15mCpu ?? inst.latestMetrics?.cpu_percent}%</strong>
                      </div>

                      <button
                        className="table-button"
                        style={{ marginTop: "8px" }}
                        onClick={() => {
                          setSelectedInstanceId(inst.instance_id);
                          setSection("Overload Predictor");
                        }}
                      >
                        ⚡ Analyze & Forecast →
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* 3. OVERLOAD PREDICTOR */}
            {section === "Overload Predictor" && (
              <section className="panel">
                <div className="welcome-row">
                  <div>
                    <h2>Time-Series Overload Prediction Model</h2>
                    <p>Forecasts capacity saturation 15–30 minutes in advance using Ordinary Least Squares regression.</p>
                  </div>
                  <div className="prediction-select-bar">
                    <label style={{ fontSize: "12px", color: "#8192b4" }}>Target Instance:</label>
                    <select
                      value={selectedInstanceId}
                      onChange={(e) => setSelectedInstanceId(e.target.value)}
                    >
                      {instances.map((inst) => (
                        <option key={inst.instance_id} value={inst.instance_id}>
                          {inst.name} ({inst.instance_type})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Countdown / Early Warning Banner */}
                {prediction?.cpuPrediction?.timeToOverloadMinutes !== null ? (
                  <div className="countdown-banner critical">
                    <span style={{ fontSize: "24px" }}>⚠️</span>
                    <div>
                      <strong>Early Overload Warning Detected!</strong>
                      <p style={{ margin: 0 }}>
                        Instance <strong>{selectedInstObj?.name}</strong> is trending upward (+{prediction?.cpuPrediction?.trendSlopePerMin}%/min) and is projected to breach critical capacity (90%) in approximately <strong>{prediction?.cpuPrediction?.timeToOverloadMinutes} minutes</strong>.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="countdown-banner normal">
                    <span style={{ fontSize: "24px" }}>✓</span>
                    <div>
                      <strong>Workload Trend Stable</strong>
                      <p style={{ margin: 0 }}>
                        Current trajectory for <strong>{selectedInstObj?.name}</strong> is within safe operating margins. No imminent capacity exhaustion detected.
                      </p>
                    </div>
                  </div>
                )}

                {/* Prediction KPI Grid */}
                <div className="prediction-kpi-grid">
                  <article className="finops-card">
                    <p>Current CPU</p>
                    <strong>{prediction?.cpuPrediction?.current ?? "—"}%</strong>
                    <span>Live reading</span>
                  </article>
                  <article className="finops-card">
                    <p>Trend Velocity</p>
                    <strong style={{ color: (prediction?.cpuPrediction?.trendSlopePerMin || 0) > 0.2 ? "#ff9eaa" : "#8ee7c2" }}>
                      {(prediction?.cpuPrediction?.trendSlopePerMin || 0) > 0 ? "+" : ""}
                      {prediction?.cpuPrediction?.trendSlopePerMin ?? "0.00"}%
                    </strong>
                    <span>Rate of change / min</span>
                  </article>
                  <article className="finops-card">
                    <p>Projected in 15 Mins</p>
                    <strong>{prediction?.cpuPrediction?.projected15m ?? "—"}%</strong>
                    <span>OLS Linear Forecast</span>
                  </article>
                  <article className="finops-card">
                    <p>Projected in 30 Mins</p>
                    <strong>{prediction?.cpuPrediction?.projected30m ?? "—"}%</strong>
                    <span>Extended Horizon</span>
                  </article>
                </div>

                {/* Forecast Trajectory Visualizer */}
                <article className="chart-panel">
                  <h3>Predictive Capacity Trajectory (Next 15 Minutes)</h3>
                  <div className="chart-canvas">
                    <Line
                      data={{
                        labels: (prediction?.cpuPrediction?.forecastCurve || []).map(
                          (pt) => `+${pt.minuteAhead}m`
                        ),
                        datasets: [
                          {
                            label: "Predicted CPU Trajectory",
                            data: (prediction?.cpuPrediction?.forecastCurve || []).map(
                              (pt) => pt.predictedValue
                            ),
                            borderColor: "#ffbd69",
                            backgroundColor: "rgba(255, 189, 105, 0.15)",
                            borderDash: [5, 5],
                            fill: true,
                            tension: 0.3,
                            pointRadius: 4,
                          },
                          {
                            label: "Critical Saturation Limit (90%)",
                            data: (prediction?.cpuPrediction?.forecastCurve || []).map(() => 90),
                            borderColor: "#ff6b81",
                            borderWidth: 2,
                            pointRadius: 0,
                          },
                        ],
                      }}
                      options={getChartOptions("%", 100)}
                    />
                  </div>
                </article>
              </section>
            )}

            {/* 4. FINOPS COST OPTIMIZER */}
            {section === "FinOps Cost Optimizer" && (
              <section className="panel">
                <div className="welcome-row">
                  <div>
                    <h2>FinOps Cloud Cost Optimization & Auto-Remediation</h2>
                    <p>Execute automated rightsizing, eliminate zombie servers, and track savings audit logs.</p>
                  </div>
                  <span className="status-pill">
                    Efficiency Score: {finops?.cloudEfficiencyScore}%
                  </span>
                </div>

                {/* FinOps KPI Strip */}
                <div className="finops-kpi-grid">
                  <article className="finops-card">
                    <p>Current Monthly Spend</p>
                    <strong>${finops?.totalMonthlySpend}</strong>
                    <span>Across {instances.length} active instances</span>
                  </article>
                  <article className="finops-card savings-highlight">
                    <p>Available Monthly Savings</p>
                    <strong>${finops?.totalIdentifiedSavings}</strong>
                    <span>Ready for 1-click execution</span>
                  </article>
                  <article className="finops-card">
                    <p>Optimized Monthly Spend</p>
                    <strong style={{ color: "#7ce8b2" }}>${finops?.optimizedMonthlySpend}</strong>
                    <span>Post-remediation target</span>
                  </article>
                  <article className="finops-card">
                    <p>Cloud Efficiency Score</p>
                    <strong>{finops?.cloudEfficiencyScore}%</strong>
                    <span>Workload-to-cost ratio</span>
                  </article>
                </div>

                {/* Cloud Budget & Burn-Rate Tracker */}
                <div className="budget-panel">
                  <div className="budget-header">
                    <div>
                      <h3 style={{ margin: 0, fontSize: "16px" }}>Monthly Cloud Budget & Burn-Rate Tracker</h3>
                      <p className="muted" style={{ margin: "4px 0 0" }}>
                        Burn Rate: <strong>${finops?.budget?.dailyBurnRate} / day</strong> · Target Budget: <strong>${finops?.budget?.monthlyBudget} / month</strong>
                      </p>
                    </div>
                    <span
                      className={`risk-pill ${
                        finops?.budget?.isOverBudget
                          ? "critical"
                          : finops?.budget?.isThresholdBreached
                          ? "moderate"
                          : "low"
                      }`}
                    >
                      {finops?.budget?.isOverBudget
                        ? "BUDGET OVERRUN"
                        : finops?.budget?.isThresholdBreached
                        ? "THRESHOLD WARNING"
                        : "WITHIN BUDGET"}
                    </span>
                  </div>

                  <div className="budget-bar-track">
                    <div
                      className="budget-bar-fill"
                      style={{
                        width: `${Math.min(100, finops?.budget?.percentageConsumed || 0)}%`,
                        background:
                          (finops?.budget?.percentageConsumed || 0) > 85
                            ? "linear-gradient(90deg, #ff9eaa, #ff6b81)"
                            : "linear-gradient(90deg, #55dbb0, #7ce8b2)",
                      }}
                    />
                  </div>

                  <div className="budget-stats">
                    <span>{finops?.budget?.percentageConsumed}% Consumed (${finops?.totalMonthlySpend})</span>
                    <span>Budget Limit: ${finops?.budget?.monthlyBudget}</span>
                  </div>
                </div>

                {/* Automated Rightsizing Recommendations */}
                <div className="welcome-row" style={{ marginTop: "28px" }}>
                  <div>
                    <h3>Active Rightsizing Opportunities ({finops?.recommendations?.length || 0})</h3>
                    <p className="muted">
                      Click <strong>"Execute Rightsizing"</strong> to autonomously resize instances and lock in savings.
                    </p>
                  </div>
                </div>

                <div className="rec-list">
                  {(finops?.recommendations || []).map((rec) => (
                    <article className="rec-card" key={rec.id || rec.instance_id}>
                      <div className="rec-info">
                        <div className="rec-title-row">
                          <span
                            className={`rec-badge ${
                              rec.recommendation_type === "TERMINATE_IDLE"
                                ? "terminate"
                                : rec.recommendation_type === "DOWNSIZE_COMPUTE"
                                ? "downsize"
                                : "modernize"
                            }`}
                          >
                            {rec.recommendation_type.replace("_", " ")}
                          </span>
                          <strong style={{ color: "#f3f6ff", fontSize: "15px" }}>
                            {rec.instance_id} ({rec.current_type} → {rec.recommended_type})
                          </strong>
                        </div>
                        <p style={{ margin: "4px 0 0", color: "#9ba7c2", fontSize: "13px", lineHeight: "1.6" }}>
                          {rec.reason}
                        </p>
                      </div>

                      <div className="rec-savings-box">
                        <div className="rec-savings-val">+${rec.monthly_savings}</div>
                        <div className="rec-savings-sub">saved per month</div>
                      </div>

                      <button
                        className="primary-button"
                        style={{
                          width: "auto",
                          margin: 0,
                          padding: "10px 18px",
                          fontSize: "12px",
                          whiteSpace: "nowrap",
                        }}
                        onClick={() => handleExecuteRemediation(rec.id || rec.instance_id)}
                        disabled={remediatingId === (rec.id || rec.instance_id)}
                      >
                        {remediatingId === (rec.id || rec.instance_id)
                          ? "Executing…"
                          : rec.recommendation_type === "TERMINATE_IDLE"
                          ? "🛑 Terminate Zombie Server"
                          : "⚡ Execute Rightsizing"}
                      </button>
                    </article>
                  ))}

                  {(!finops?.recommendations || finops.recommendations.length === 0) && (
                    <div className="empty-row">
                      ✓ No cloud waste detected! All active instances are rightsized to peak efficiency.
                    </div>
                  )}
                </div>

                {/* Remediation Audit Logs */}
                <div className="welcome-row" style={{ marginTop: "36px" }}>
                  <div>
                    <h3>Immutable FinOps Remediation Audit Trail</h3>
                    <p className="muted">Log of all autonomous resizing actions executed across your cloud fleet.</p>
                  </div>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Timestamp</th>
                        <th>Instance</th>
                        <th>Action</th>
                        <th>Tier Change</th>
                        <th>Monthly Savings</th>
                        <th>Executed By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td>{log.executed_at}</td>
                          <td><strong>{log.instance_id}</strong></td>
                          <td><span className="instance-type-badge">{log.action_type}</span></td>
                          <td>{log.previous_tier} → <strong>{log.new_tier}</strong></td>
                          <td style={{ color: "#55dbb0", fontWeight: "700" }}>+${log.monthly_savings}/mo</td>
                          <td>{log.executed_by}</td>
                        </tr>
                      ))}
                      {auditLogs.length === 0 && (
                        <tr>
                          <td colSpan={6} className="empty-row">
                            No remediation actions executed yet. Click "Execute Rightsizing" above to generate your first audit log!
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* 5. HISTORICAL ANALYTICS */}
            {section === "Historical Analytics" && (
              <section className="panel">
                <h2>Historical Workload Analytics</h2>
                <p className="muted">Time-series metric trends from the last {history.length} telemetry samples.</p>

                {history.length === 0 ? (
                  <p className="muted">No historical readings are available yet.</p>
                ) : (
                  <>
                    <article className="chart-panel">
                      <h3>CPU Utilization (%)</h3>
                      <div className="chart-canvas">
                        <Line
                          data={{
                            labels: history.map((row) => formatChartTime(row.recorded_at)),
                            datasets: [
                              {
                                label: "CPU",
                                data: history.map((row) => row.cpu_percent),
                                borderColor: "#71a7ff",
                                backgroundColor: "rgba(113,167,255,.12)",
                                fill: true,
                                tension: 0.3,
                                pointRadius: 2,
                              },
                            ],
                          }}
                          options={getChartOptions("%", 100)}
                        />
                      </div>
                    </article>

                    <article className="chart-panel">
                      <h3>Memory and Disk Capacity (%)</h3>
                      <div className="chart-canvas">
                        <Line
                          data={{
                            labels: history.map((row) => formatChartTime(row.recorded_at)),
                            datasets: [
                              {
                                label: "Memory",
                                data: history.map((row) => row.memory_percent),
                                borderColor: "#a88aff",
                                tension: 0.3,
                                pointRadius: 2,
                              },
                              {
                                label: "Disk",
                                data: history.map((row) => row.disk_percent),
                                borderColor: "#55dbb0",
                                tension: 0.3,
                                pointRadius: 2,
                              },
                            ],
                          }}
                          options={getChartOptions("%", 100)}
                        />
                      </div>
                    </article>
                  </>
                )}
              </section>
            )}

            {/* 6. ALERT CENTER */}
            {section === "Alert Center" && (
              <section className="panel">
                <h2>Alert & Anomaly Center</h2>
                <p className="muted">Configure static thresholds and inspect ML-detected anomalies.</p>

                <form className="threshold-form" onSubmit={saveAlertSettings}>
                  <div className="threshold-grid">
                    <label className="threshold-card">
                      <span>CPU Threshold (%)</span>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        required
                        value={thresholds.cpu_threshold}
                        onChange={(e) =>
                          setThresholds((c) => ({ ...c, cpu_threshold: e.target.value }))
                        }
                      />
                      <small>Alert when CPU reaches this value.</small>
                    </label>

                    <label className="threshold-card">
                      <span>Memory Threshold (%)</span>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        required
                        value={thresholds.memory_threshold}
                        onChange={(e) =>
                          setThresholds((c) => ({ ...c, memory_threshold: e.target.value }))
                        }
                      />
                      <small>Alert when RAM reaches this value.</small>
                    </label>

                    <label className="threshold-card">
                      <span>Disk Threshold (%)</span>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        required
                        value={thresholds.disk_threshold}
                        onChange={(e) =>
                          setThresholds((c) => ({ ...c, disk_threshold: e.target.value }))
                        }
                      />
                      <small>Alert when disk usage reaches this value.</small>
                    </label>
                  </div>
                  <button className="primary-button threshold-save" type="submit">
                    Save Threshold Settings
                  </button>
                  {thresholdMessage && (
                    <p className="threshold-status" role="status">
                      {thresholdMessage}
                    </p>
                  )}
                </form>

                <div className="alert-history-heading">
                  <div>
                    <h3>Alert History</h3>
                    <p className="muted">{activeAlerts} active alerts · {alerts.length} total events</p>
                  </div>
                  <label className="alert-filter">
                    Show:
                    <select
                      value={alertFilter}
                      onChange={(e) => setAlertFilter(e.target.value)}
                    >
                      <option value="all">All Alerts & Anomalies</option>
                      <option value="active">Active Only</option>
                      <option value="resolved">Resolved Only</option>
                    </select>
                  </label>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Detector</th>
                        <th>Instance</th>
                        <th>Metric</th>
                        <th>Severity</th>
                        <th>Message</th>
                        <th>Status</th>
                        <th>Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAlerts.map((alert) => (
                        <tr key={alert.id}>
                          <td>
                            <span className="instance-type-badge">
                              {alert.detector || "threshold"}
                            </span>
                          </td>
                          <td><strong>{alert.instance_id || "cluster"}</strong></td>
                          <td>{alert.metric}</td>
                          <td>{alert.severity}</td>
                          <td className="alert-message-cell">{alert.message}</td>
                          <td>
                            <span className={`alert-status ${alert.status}`}>
                              {alert.status}
                            </span>
                          </td>
                          <td>{alert.created_at}</td>
                        </tr>
                      ))}
                      {filteredAlerts.length === 0 && (
                        <tr>
                          <td colSpan={7} className="empty-row">
                            No alerts match this filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* 7. RESEARCH BENCHMARK */}
            {section === "Research Benchmark" && (
              <section className="panel">
                <div className="welcome-row">
                  <div>
                    <h2>Comparative Research Evaluation</h2>
                    <p>Quantitative analysis evaluating Static Thresholds vs. CloudPulse ML Anomaly & Predictive Detection.</p>
                  </div>
                  <span className="status-pill">Academic Defense Module</span>
                </div>

                <div className="table-wrap" style={{ marginTop: "18px" }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Research Metric</th>
                        <th>Traditional Static Threshold</th>
                        <th>CloudPulse Intelligent Engine</th>
                        <th>Academic / Operational Advantage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(benchmark?.metricsSummary || []).map((row, idx) => (
                        <tr key={idx}>
                          <td><strong>{row.metric}</strong></td>
                          <td style={{ color: "#ffabb5" }}>{row.staticThreshold}</td>
                          <td style={{ color: "#7ce8b2", fontWeight: "600" }}>{row.cloudpulseML}</td>
                          <td><span className="benchmark-badge">{row.advantage}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="welcome-row" style={{ marginTop: "32px" }}>
                  <div>
                    <h3>Empirical Experimental Scenarios</h3>
                    <p className="muted">Real-world workload fault injections tested against both detection mechanisms.</p>
                  </div>
                </div>

                <div className="scenario-grid">
                  {(benchmark?.experimentalScenarios || []).map((exp) => (
                    <article className="scenario-card" key={exp.id}>
                      <h4>{exp.id}: {exp.scenario}</h4>
                      <div className="scenario-row">
                        <label>Traditional Threshold Result:</label>
                        <p>{exp.staticThresholdResult}</p>
                      </div>
                      <div className="scenario-row">
                        <label>CloudPulse Result:</label>
                        <p>{exp.cloudpulseResult}</p>
                      </div>
                      <div className="scenario-verdict">
                        Verdict: {exp.verdict}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* 8. SETTINGS & INTEGRATIONS */}
            {section === "Settings & Integrations" && (
              <section className="panel">
                <div className="welcome-row">
                  <div>
                    <h2>Enterprise Integrations & Cloud Credentials</h2>
                    <p>Configure Slack/Discord webhook alerts and manage AWS Cloud Provider connections.</p>
                  </div>
                  <span className="status-pill">Production SaaS Hub</span>
                </div>

                <div className="settings-grid">
                  {/* Webhook Alert Card */}
                  <article className="settings-card">
                    <h3>💬 Slack & Discord Webhook Alerts</h3>
                    <p className="muted small">
                      Automatically dispatch early overload predictions, ML anomalies, and FinOps actions to your team.
                    </p>

                    <form className="settings-form" onSubmit={handleSaveWebhooks}>
                      <label>
                        Webhook URL
                        <input
                          type="url"
                          placeholder="https://hooks.slack.com/services/... or Discord Webhook"
                          value={webhookSettings.webhook_url}
                          onChange={(e) =>
                            setWebhookSettings((c) => ({ ...c, webhook_url: e.target.value }))
                          }
                        />
                      </label>

                      <label>
                        Webhook Service Format
                        <select
                          value={webhookSettings.webhook_type}
                          onChange={(e) =>
                            setWebhookSettings((c) => ({ ...c, webhook_type: e.target.value }))
                          }
                        >
                          <option value="slack">Slack Incoming Webhook</option>
                          <option value="discord">Discord Channel Webhook</option>
                        </select>
                      </label>

                      <div className="checkbox-group">
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={webhookSettings.notify_on_overload}
                            onChange={(e) =>
                              setWebhookSettings((c) => ({ ...c, notify_on_overload: e.target.checked }))
                            }
                          />
                          Notify on Predicted Capacity Overload (15m warning)
                        </label>

                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={webhookSettings.notify_on_anomaly}
                            onChange={(e) =>
                              setWebhookSettings((c) => ({ ...c, notify_on_anomaly: e.target.checked }))
                            }
                          />
                          Notify on Statistical ML Anomaly (Z-score surge)
                        </label>

                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={webhookSettings.notify_on_remediation}
                            onChange={(e) =>
                              setWebhookSettings((c) => ({ ...c, notify_on_remediation: e.target.checked }))
                            }
                          />
                          Notify on FinOps Auto-Remediation Execution
                        </label>
                      </div>

                      <div style={{ display: "flex", gap: "10px" }}>
                        <button className="primary-button" type="submit" style={{ flex: 1 }}>
                          Save Webhook Settings
                        </button>
                        <button
                          type="button"
                          className="table-button"
                          onClick={handleTestWebhook}
                          style={{ marginTop: "24px" }}
                        >
                          🔔 Send Test Alert
                        </button>
                      </div>
                    </form>
                  </article>

                  {/* AWS IAM Credentials Card */}
                  <article className="settings-card">
                    <h3>☁ AWS Cloud Provider Credentials</h3>
                    <p className="muted small">
                      Connect live AWS IAM credentials for real EC2 & CloudWatch telemetry syncing.
                    </p>

                    <div className="summary-row">
                      <span>Current Mode</span>
                      <strong style={{ color: awsStatus.mode === "LIVE_AWS" ? "#7ce8b2" : "#ffbd69" }}>
                        {awsStatus.mode === "LIVE_AWS" ? "● Connected (Live AWS)" : "○ Fleet Simulator"}
                      </strong>
                    </div>

                    <form className="settings-form" onSubmit={handleConnectAws}>
                      <label>
                        AWS Access Key ID
                        <input
                          type="text"
                          placeholder="AKIAIOSFODNN7EXAMPLE"
                          value={awsForm.access_key_id}
                          onChange={(e) => setAwsForm((c) => ({ ...c, access_key_id: e.target.value }))}
                        />
                      </label>

                      <label>
                        AWS Secret Access Key
                        <input
                          type="password"
                          placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
                          value={awsForm.secret_access_key}
                          onChange={(e) =>
                            setAwsForm((c) => ({ ...c, secret_access_key: e.target.value }))
                          }
                        />
                      </label>

                      <label>
                        Default AWS Region
                        <select
                          value={awsForm.region}
                          onChange={(e) => setAwsForm((c) => ({ ...c, region: e.target.value }))}
                        >
                          <option value="us-east-1">US East (N. Virginia)</option>
                          <option value="us-west-2">US West (Oregon)</option>
                          <option value="ap-south-1">Asia Pacific (Mumbai)</option>
                          <option value="eu-west-1">Europe (Ireland)</option>
                        </select>
                      </label>

                      <div style={{ display: "flex", gap: "10px", marginTop: "10px" }}>
                        <button className="primary-button" type="submit" style={{ flex: 1 }}>
                          Verify & Connect AWS
                        </button>
                        {awsStatus.mode === "LIVE_AWS" && (
                          <button
                            type="button"
                            className="table-button danger"
                            onClick={handleDisconnectAws}
                            style={{ marginTop: "24px" }}
                          >
                            Disconnect
                          </button>
                        )}
                      </div>
                    </form>
                  </article>
                </div>
              </section>
            )}

            {/* 9. MY FILES */}
            {section === "My Files" && (
              <FilesPanel files={files} onChanged={loadDashboard} />
            )}
          </>
        )}
      </main>
    </div>
  );
}

function FilesPanel({ files, onChanged }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function upload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const body = new FormData();
    body.append("file", file);
    setBusy(true);
    setMessage("");

    try {
      await apiRequest("/api/files", { method: "POST", body });
      setMessage("File uploaded successfully.");
      await onChanged();
    } catch (uploadError) {
      setMessage(uploadError.message);
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  async function removeFile(id) {
    if (!window.confirm("Delete this file permanently?")) return;

    try {
      await apiRequest(`/api/files/${id}`, { method: "DELETE" });
      setMessage("File deleted.");
      await onChanged();
    } catch (deleteError) {
      setMessage(deleteError.message);
    }
  }

  async function downloadFile(id, name) {
    try {
      const response = await fetch(`http://localhost:5000/api/files/${id}/download`, {
        credentials: "include",
      });
      if (!response.ok) {
        if (response.status === 401) throw new Error("Your session expired. Please sign in again.");
        throw new Error("Could not download the file.");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setMessage(downloadError.message);
    }
  }

  return (
    <section className="panel">
      <h2>My Files (Cloud Storage Simulation)</h2>
      <p className="muted">Maximum individual file size: 16 MB. Account quota: 50 MB.</p>
      <label className="upload-button">
        {busy ? "Uploading…" : "＋ Upload File"}
        <input type="file" onChange={upload} disabled={busy} hidden />
      </label>
      {message && <p className="muted" role="status">{message}</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>File Name</th>
              <th>Size</th>
              <th>Uploaded</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {files.map((file) => (
              <tr key={file.id}>
                <td>{file.original_name}</td>
                <td>{(file.size / 1024).toFixed(1)} KB</td>
                <td>{file.uploaded_at}</td>
                <td>
                  <button className="table-button" onClick={() => downloadFile(file.id, file.original_name)}>
                    Download
                  </button>{" "}
                  <button className="table-button danger" onClick={() => removeFile(file.id)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {!files.length && (
              <tr>
                <td colSpan={4} className="empty-row">
                  No files uploaded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
