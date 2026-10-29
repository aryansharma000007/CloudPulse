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

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend
);
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";

const sections = [
  "Dashboard",
  "Cloud Monitor",
  "Historical Analytics",
  "Alert Center",
  "My Files",
  "Activity Logs",
];
function formatChartTime(value) {
  if (!value) return "";

  let timestamp = String(value).replace(" ", "T");

  // SQLite timestamps without a timezone are treated as UTC.
  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(timestamp)) {
    timestamp += "Z";
  }

  const date = new Date(timestamp);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
}

function getChartOptions(suffix = "%", max = 100) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      intersect: false,
      mode: "index",
    },
    plugins: {
      legend: {
        labels: { color: "#cbd5e1" },
      },
      tooltip: {
        callbacks: {
          label: (context) =>
            `${context.dataset.label}: ${context.parsed.y}${suffix}`,
        },
      },
    },
    scales: {
      x: {
        ticks: {
          color: "#94a3b8",
          maxTicksLimit: 8,
          maxRotation: 0,
        },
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
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    try {
      const [me, live, alertData, fileData, historyData] =
        await Promise.all([
          apiRequest("/api/me"),
          apiRequest("/api/monitor"),
          apiRequest("/api/alerts?limit=100"),
          apiRequest("/api/files"),
          apiRequest("/api/monitor/history?limit=30"),
        ]);

      setUser(me.user?.email || "");
      setMetrics(live);
      setAlerts(alertData.alerts || []);
      setFiles(fileData.files || []);
      setHistory(historyData.samples || []);
      setError("");
    } catch (err) {
      if (err.message.includes("401")) {
        navigate("/login", { replace: true });
        return;
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadDashboard();
    const timer = window.setInterval(loadDashboard, 5000);
    return () => window.clearInterval(timer);
  }, [loadDashboard]);

  async function logout() {
    try {
      await apiRequest("/api/logout", { method: "POST" });
    } finally {
      navigate("/login", { replace: true });
    }
  }

  const activeAlerts = alerts.filter((a) => a.status === "active").length;

  const cards = [
    {
      label: "CPU Usage",
      value: metrics ? `${metrics.cpu_percent}%` : "—",
      detail: "Processor utilization",
    },
    {
      label: "Memory Usage",
      value: metrics ? `${metrics.memory_percent}%` : "—",
      detail: metrics
        ? `${metrics.memory_used_gb} / ${metrics.memory_total_gb} GB used`
        : "RAM utilization",
    },
    {
      label: "Disk Usage",
      value: metrics ? `${metrics.disk_percent}%` : "—",
      detail: metrics
        ? `${metrics.disk_used_gb} / ${metrics.disk_total_gb} GB used`
        : "Storage utilization",
    },
    {
      label: "Active Alerts",
      value: activeAlerts,
      detail: `${alerts.length} alerts loaded`,
    },
  ];

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">☁ CloudPulse</div>
        <p className="sidebar-label">WORKSPACE</p>

        <nav className="sidebar-nav">
          {sections.map((item, index) => (
            <button
              key={item}
              className={section === item ? "nav-item selected" : "nav-item"}
              onClick={() => setSection(item)}
            >
              <span>{["▦", "◉", "▥", "⚠", "▤", "◷"][index]}</span>
              {item}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-user" title={user}>
            Signed in as<br />
            <strong>{user || "CloudPulse user"}</strong>
          </div>
          <button className="logout-button" onClick={logout}>
            ↪ Log out
          </button>
          <p className="sidebar-version">CloudPulse v1.0</p>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="topbar">
          <div>
            <p className="eyebrow">CLOUD RESOURCE WORKSPACE</p>
            <h1>{section}</h1>
          </div>
          <button className="refresh-button" onClick={loadDashboard}>
            ↻ Refresh
          </button>
        </header>

        {error && <div className="dashboard-error">{error}</div>}

        {loading && !metrics ? (
          <div className="panel">Loading your CloudPulse data…</div>
        ) : (
          <>
            {section === "Dashboard" && (
              <>
                <div className="welcome-row">
                  <div>
                    <h2>Your workspace at a glance</h2>
                    <p>Live readings from the machine running the backend.</p>
                  </div>
                  <span className="status-pill">● Backend connected</span>
                </div>

                <div className="metric-grid">
                  {cards.map((card) => (
                    <article className="metric-card" key={card.label}>
                      <p>{card.label}</p>
                      <strong>{card.value}</strong>
                      <span>{card.detail}</span>
                    </article>
                  ))}
                </div>

                <div className="content-grid">
                  <section className="panel">
                    <h2>Resource overview</h2>
                    {[
                      ["CPU", metrics?.cpu_percent],
                      ["Memory", metrics?.memory_percent],
                      ["Disk", metrics?.disk_percent],
                    ].map(([label, value]) => (
                      <div className="progress-item" key={label}>
                        <div className="progress-heading">
                          <span>{label}</span>
                          <strong>{value ?? "—"}{value != null ? "%" : ""}</strong>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${Math.min(100, Math.max(0, value || 0))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </section>

                  <section className="panel">
                    <h2>Workspace summary</h2>
                    <div className="summary-row">
                      <span>Stored files</span><strong>{files.length}</strong>
                    </div>
                    <div className="summary-row">
                      <span>Historical samples</span><strong>{history.length}</strong>
                    </div>
                    <div className="summary-row">
                      <span>Active alerts</span><strong>{activeAlerts}</strong>
                    </div>
                    <p className="muted small">
                      Live readings refresh every five seconds.
                    </p>
                  </section>
                </div>
              </>
            )}

            {section === "Cloud Monitor" && (
              <section className="panel">
                <h2>Live system metrics</h2>
                <p className="muted">
                  These values come from the computer running Flask, not AWS.
                </p>
                <div className="metric-grid">
                  {cards.slice(0, 3).map((card) => (
                    <article className="metric-card" key={card.label}>
                      <p>{card.label}</p>
                      <strong>{card.value}</strong>
                      <span>{card.detail}</span>
                    </article>
                  ))}
                </div>
                <div className="summary-row">
                  <span>Total network sent</span>
                  <strong>{metrics?.network_sent_mb ?? "—"} MB</strong>
                </div>
                <div className="summary-row">
                  <span>Total network received</span>
                  <strong>{metrics?.network_received_mb ?? "—"} MB</strong>
                </div>
              </section>
            )}

            {section === "Historical Analytics" && (
  <section className="panel">
    <h2>Historical Analytics</h2>
    <p className="muted">
      Trends from your last {history.length} recorded samples.
      These measurements represent the local computer running Flask.
    </p>

    {history.length === 0 ? (
      <p className="muted">
        No historical readings are available yet.
      </p>
    ) : (
      <>
        <article className="chart-panel">
          <h3>CPU Utilization</h3>
          <div className="chart-canvas">
            <Line
              data={{
                labels: history.map((row) =>
                  formatChartTime(row.recorded_at)
                ),
                datasets: [{
                  label: "CPU",
                  data: history.map((row) => row.cpu_percent),
                  borderColor: "#71a7ff",
                  backgroundColor: "rgba(113,167,255,.12)",
                  fill: true,
                  tension: 0.3,
                  pointRadius: 2,
                }],
              }}
              options={getChartOptions("%", 100)}
            />
          </div>
        </article>

        <article className="chart-panel">
          <h3>Memory and Disk Usage</h3>
          <div className="chart-canvas">
            <Line
              data={{
                labels: history.map((row) =>
                  formatChartTime(row.recorded_at)
                ),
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

        <article className="chart-panel">
          <h3>Network Traffic</h3>
          <div className="chart-canvas">
            <Line
              data={{
                labels: history.map((row) =>
                  formatChartTime(row.recorded_at)
                ),
                datasets: [
                  {
                    label: "Sent",
                    data: history.map((row) => row.network_sent_mb),
                    borderColor: "#71a7ff",
                    tension: 0.3,
                    pointRadius: 2,
                  },
                  {
                    label: "Received",
                    data: history.map((row) => row.network_received_mb),
                    borderColor: "#ffbd69",
                    tension: 0.3,
                    pointRadius: 2,
                  },
                ],
              }}
              options={getChartOptions(" MB", null)}
            />
          </div>
        </article>
      </>
    )}
  </section>
)}

            {section === "Alert Center" && (
              <section className="panel">
                <h2>Alert history</h2>
                <p className="muted">{activeAlerts} active alerts</p>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Severity</th><th>Resource</th><th>Message</th><th>Status</th><th>Time</th></tr>
                    </thead>
                    <tbody>
                      {alerts.map((alert) => (
                        <tr key={alert.id}>
                          <td>{alert.severity}</td>
                          <td>{alert.metric}</td>
                          <td>{alert.message}</td>
                          <td>{alert.status}</td>
                          <td>{alert.created_at}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {section === "My Files" && (
              <FilesPanel files={files} onChanged={loadDashboard} />
            )}

            {section === "Activity Logs" && (
              <section className="panel">
                <h2>Recent activity</h2>
                <p className="muted">
                  Latest readings and alerts retrieved from your backend.
                </p>
                <div className="summary-row">
                  <span>Metrics recorded</span><strong>{history.length}</strong>
                </div>
                <div className="summary-row">
                  <span>Alerts loaded</span><strong>{alerts.length}</strong>
                </div>
                <div className="summary-row">
                  <span>Files available</span><strong>{files.length}</strong>
                </div>
              </section>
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
    } catch (error) {
      setMessage(error.message);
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
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function downloadFile(id, name) {
    try {
      const response = await fetch(
        `http://localhost:5000/api/files/${id}/download`,
        { credentials: "include" }
      );
      if (!response.ok) {
        throw new Error("Could not download the file. Please sign in again.");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(error.message);
    }
  }

  return (
    <section className="panel">
      <h2>My Files</h2>
      <p className="muted">Maximum individual file size: 16 MB. Account quota: 50 MB.</p>
      <label className="upload-button">
        {busy ? "Uploading…" : "＋ Upload file"}
        <input type="file" onChange={upload} disabled={busy} hidden />
      </label>
      {message && <p className="muted">{message}</p>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>File name</th><th>Size</th><th>Uploaded</th><th>Actions</th></tr></thead>
          <tbody>
            {files.map((file) => (
              <tr key={file.id}>
                <td>{file.original_name}</td>
                <td>{(file.size / 1024).toFixed(1)} KB</td>
                <td>{file.uploaded_at}</td>
                <td>
                  <button className="table-button" onClick={() => downloadFile(file.id, file.original_name)}>Download</button>{" "}
                  <button className="table-button danger" onClick={() => removeFile(file.id)}>Delete</button>
                </td>
              </tr>
            ))}
            {!files.length && <tr><td colSpan="4">No files uploaded yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
