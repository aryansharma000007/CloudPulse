
const API_URL = "http://127.0.0.1:5000";

const fileInput = document.getElementById("fileInput");
const fileList = document.getElementById("fileList");
const totalFiles = document.getElementById("totalFiles");
const storageUsed = document.getElementById("storageUsed");

let files = [];
let monitorTimer = null;
let historyTimer = null;

let cpuHistoryChart = null;
let memoryDiskHistoryChart = null;
let networkHistoryChart = null;

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function addActivity(message) {
  const list = document.getElementById("activityList");
  if (!list) return;

  const item = document.createElement("li");
  item.textContent = `${new Date().toLocaleTimeString()} — ${message}`;
  list.prepend(item);
}

async function checkLogin() {
  try {
    const response = await fetch(`${API_URL}/api/me`, {
      credentials: "include"
    });

    if (!response.ok) {
      window.location.replace("login.html");
      return false;
    }

    document.body.style.visibility = "visible";
    return true;
  } catch (error) {
    document.body.style.visibility = "visible";
    alert("Cannot verify your session. Make sure the backend is running.");
    return false;
  }
}

function renderFiles() {
  if (!fileList || !totalFiles || !storageUsed) return;

  totalFiles.textContent = files.length;

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  storageUsed.textContent = formatSize(totalBytes);

  fileList.replaceChildren();

  if (files.length === 0) {
    const row = fileList.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.className = "empty";
    cell.textContent = "No files yet. Upload a file to get started.";
    return;
  }

  files.forEach((file) => {
    const row = fileList.insertRow();
    const nameCell = row.insertCell();
    const sizeCell = row.insertCell();
    const typeCell = row.insertCell();
    const actionCell = row.insertCell();

    nameCell.textContent = file.original_name;
    sizeCell.textContent = formatSize(file.size);
    typeCell.textContent = file.original_name.includes(".")
      ? file.original_name.split(".").pop().toUpperCase()
      : "File";

    const downloadButton = document.createElement("button");
    downloadButton.textContent = "Download";
    downloadButton.className = "secondary-btn";
    downloadButton.style.margin = "0 6px 0 0";
    downloadButton.style.padding = "7px 9px";
    downloadButton.addEventListener("click", () => downloadFile(file.id));

    const deleteButton = document.createElement("button");
    deleteButton.textContent = "Delete";
    deleteButton.className = "secondary-btn";
    deleteButton.style.marginTop = "0";
    deleteButton.style.padding = "7px 9px";
    deleteButton.addEventListener("click", () => deleteFile(file.id));

    actionCell.append(downloadButton, deleteButton);
  });
}

async function loadFiles() {
  try {
    const response = await fetch(`${API_URL}/api/files`, {
      credentials: "include"
    });

    if (response.status === 401) {
      window.location.replace("login.html");
      return;
    }

    if (!response.ok) throw new Error("Could not load files");

    const data = await response.json();
    files = data.files;
    renderFiles();
  } catch (error) {
    addActivity("Could not load files from the backend");
    console.error("Load files:", error);
  }
}

async function uploadFiles() {
  const selectedFiles = Array.from(fileInput.files || []);
  fileInput.value = "";

  for (const file of selectedFiles) {
    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch(`${API_URL}/api/files`, {
        method: "POST",
        credentials: "include",
        body: formData
      });

      const result = await response.json();

      if (!response.ok) {
        addActivity(`Upload failed: ${result.error || file.name}`);
        continue;
      }

      addActivity(`Uploaded ${file.name}`);
    } catch (error) {
      addActivity(`Upload failed: ${file.name}`);
      console.error("Upload file:", error);
    }
  }

  await loadFiles();
}

async function downloadFile(fileId) {
  try {
    const response = await fetch(
      `${API_URL}/api/files/${fileId}/download`,
      { credentials: "include" }
    );

    if (response.status === 401) {
      window.location.replace("login.html");
      return;
    }

    if (!response.ok) throw new Error("Download failed");

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download =
      files.find(file => file.id === fileId)?.original_name || "download";

    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    addActivity("Downloaded a file");
  } catch (error) {
    alert("Could not download the file.");
    console.error("Download:", error);
  }
}

async function deleteFile(fileId) {
  const file = files.find(item => item.id === fileId);
  if (!file || !confirm(`Delete "${file.original_name}"?`)) return;

  try {
    const response = await fetch(`${API_URL}/api/files/${fileId}`, {
      method: "DELETE",
      credentials: "include"
    });

    const result = await response.json();

    if (response.status === 401) {
      window.location.replace("login.html");
      return;
    }

    if (!response.ok) throw new Error(result.error || "Delete failed");

    addActivity(`Deleted ${file.original_name}`);
    await loadFiles();
  } catch (error) {
    alert(error.message || "Could not delete the file.");
  }
}

async function checkHealth() {
  const title = document.getElementById("healthTitle");
  const message = document.getElementById("healthMessage");
  const apiStatus = document.getElementById("apiStatus");
  const indicator = document.getElementById("healthIndicator");

  if (!title || !message || !apiStatus || !indicator) return;

  title.textContent = "Checking service...";
  message.textContent = "Connecting to the CloudPulse API";
  apiStatus.textContent = "Checking";

  try {
    const response = await fetch(`${API_URL}/health`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();
    if (data.status !== "healthy") {
      throw new Error("Unexpected health response");
    }

    title.textContent = "All systems operational";
    message.textContent = "CloudPulse backend is responding.";
    apiStatus.textContent = "Healthy";
    apiStatus.style.color = "#4adea2";
    indicator.textContent = "●";
    indicator.style.color = "#4adea2";

    const healthy = document.querySelector(".card .healthy");
    if (healthy) healthy.textContent = "Healthy";
  } catch (error) {
    title.textContent = "Backend unavailable";
    message.textContent = "Start the Flask server and retry.";
    apiStatus.textContent = "Offline";
    apiStatus.style.color = "#fb7185";
    indicator.style.color = "#fb7185";

    const healthy = document.querySelector(".card .healthy");
    if (healthy) healthy.textContent = "Offline";

    console.error("CloudPulse health check:", error);
  }
}

function updateMetric(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function updateUsageBar(id, percentage) {
  const bar = document.getElementById(id);
  if (!bar) return;

  const value = Math.max(0, Math.min(100, Number(percentage) || 0));
  bar.style.width = `${value}%`;
  bar.setAttribute("aria-valuenow", String(value));

  bar.style.backgroundColor =
    value >= 90 ? "#fb7185" :
    value >= 75 ? "#fbbf24" :
    "#4adea2";
}

async function loadMonitoring() {
  try {
    const response = await fetch(`${API_URL}/api/monitor`, {
      credentials: "include"
    });

    if (response.status === 401) {
      window.location.replace("login.html");
      return;
    }

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();

    updateMetric("cpuValue", `${data.cpu_percent}%`);
    updateMetric("memoryValue", `${data.memory_percent}%`);
    updateMetric(
      "memoryDetails",
      `${data.memory_used_gb} / ${data.memory_total_gb} GB`
    );
    updateMetric("diskValue", `${data.disk_percent}%`);
    updateMetric(
      "diskDetails",
      `${data.disk_used_gb} / ${data.disk_total_gb} GB`
    );
    updateMetric("networkSent", `${data.network_sent_mb} MB`);
    updateMetric("networkReceived", `${data.network_received_mb} MB`);

    updateUsageBar("cpuBar", data.cpu_percent);
    updateUsageBar("memoryBar", data.memory_percent);
    updateUsageBar("diskBar", data.disk_percent);

    updateMetric("monitorStatus", "Live");
    updateMetric(
      "monitorUpdated",
      `Updated ${new Date().toLocaleTimeString()}`
    );

    const warning = document.getElementById("monitorWarning");

    if (warning) {
      const highResources = [];

      if (data.cpu_percent >= 90) highResources.push("CPU");
      if (data.memory_percent >= 90) highResources.push("RAM");
      if (data.disk_percent >= 90) highResources.push("disk");

      warning.textContent = highResources.length
        ? `Warning: High ${highResources.join(", ")} usage detected.`
        : "Resource usage is within the configured warning threshold.";

      warning.style.color = highResources.length ? "#fb7185" : "#4adea2";
    }
  } catch (error) {
    updateMetric("monitorStatus", "Unavailable");
    updateMetric("monitorWarning", "Unable to retrieve live metrics.");
    console.error("CloudPulse monitoring:", error);
  }
}

// Historical analytics and Chart.js
function formatHistoryTime(value) {
  if (!value) return "Unknown";

  // Backend timestamps are stored as SQLite-style local timestamps.
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString();
}

function createOrUpdateChart(existingChart, canvasId, config) {
  const canvas = document.getElementById(canvasId);

  if (!canvas || typeof Chart === "undefined") {
    throw new Error(
      "Chart.js is unavailable. Check your internet connection and CDN script."
    );
  }

  if (existingChart) {
    existingChart.data = config.data;
    existingChart.options = config.options;
    existingChart.update();
    return existingChart;
  }

  return new Chart(canvas, config);
}

function getChartOptions(yAxisTitle, percentage = false) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      intersect: false,
      mode: "index"
    },
    plugins: {
      legend: {
        labels: {
          color: "#cbd5e1"
        }
      },
      tooltip: {
        callbacks: {
          label(context) {
            const suffix = percentage ? "%" : " MB";
            return `${context.dataset.label}: ${context.parsed.y}${suffix}`;
          }
        }
      }
    },
    scales: {
      x: {
        ticks: {
          color: "#94a3b8",
          maxTicksLimit: 8,
          maxRotation: 0
        },
        grid: {
          color: "rgba(148, 163, 184, 0.10)"
        }
      },
      y: {
        beginAtZero: true,
        ...(percentage ? { max: 100 } : {}),
        title: {
          display: true,
          text: yAxisTitle,
          color: "#cbd5e1"
        },
        ticks: {
          color: "#94a3b8"
        },
        grid: {
          color: "rgba(148, 163, 184, 0.10)"
        }
      }
    }
  };
}

async function loadHistory() {
  const status = document.getElementById("historyStatus");
  const rangeSelect = document.getElementById("historyRange");
  const refreshButton = document.getElementById("refreshHistory");

  if (status) status.textContent = "Loading history...";
  if (refreshButton) refreshButton.disabled = true;

  try {
    if (typeof Chart === "undefined") {
      throw new Error(
        "Chart.js did not load. Check your internet connection and refresh the page."
      );
    }

    const response = await fetch(`${API_URL}/api/monitor/history`, {
      credentials: "include"
    });

    if (response.status === 401) {
      window.location.replace("login.html");
      return;
    }

    if (!response.ok) {
      throw new Error(`History API returned HTTP ${response.status}`);
    }

    const result = await response.json();
    const samples = Array.isArray(result.samples) ? result.samples : [];

    const requestedCount = Number(rangeSelect?.value || 50);
    const selectedSamples = samples.slice(-requestedCount);

    if (selectedSamples.length === 0) {
      if (status) {
        status.textContent = "No historical readings yet. Keep monitoring active.";
      }
      return;
    }

    const labels = selectedSamples.map(sample =>
      formatHistoryTime(sample.recorded_at)
    );

    const cpuData = selectedSamples.map(sample =>
      Number(sample.cpu_percent)
    );
    const memoryData = selectedSamples.map(sample =>
      Number(sample.memory_percent)
    );
    const diskData = selectedSamples.map(sample =>
      Number(sample.disk_percent)
    );
    const sentData = selectedSamples.map(sample =>
      Number(sample.network_sent_mb)
    );
    const receivedData = selectedSamples.map(sample =>
      Number(sample.network_received_mb)
    );

    cpuHistoryChart = createOrUpdateChart(
      cpuHistoryChart,
      "cpuHistoryChart",
      {
        type: "line",
        data: {
          labels,
          datasets: [{
            label: "CPU Usage",
            data: cpuData,
            borderColor: "#60a5fa",
            backgroundColor: "rgba(96, 165, 250, 0.15)",
            fill: true,
            tension: 0.25,
            pointRadius: 2
          }]
        },
        options: getChartOptions("Usage (%)", true)
      }
    );

    memoryDiskHistoryChart = createOrUpdateChart(
      memoryDiskHistoryChart,
      "memoryDiskHistoryChart",
      {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "RAM Usage",
              data: memoryData,
              borderColor: "#fbbf24",
              backgroundColor: "rgba(251, 191, 36, 0.08)",
              tension: 0.25,
              pointRadius: 2
            },
            {
              label: "Disk Usage",
              data: diskData,
              borderColor: "#4adea2",
              backgroundColor: "rgba(74, 222, 162, 0.08)",
              tension: 0.25,
              pointRadius: 2
            }
          ]
        },
        options: getChartOptions("Usage (%)", true)
      }
    );

    networkHistoryChart = createOrUpdateChart(
      networkHistoryChart,
      "networkHistoryChart",
      {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "Data Sent",
              data: sentData,
              borderColor: "#c084fc",
              tension: 0.25,
              pointRadius: 2
            },
            {
              label: "Data Received",
              data: receivedData,
              borderColor: "#38bdf8",
              tension: 0.25,
              pointRadius: 2
            }
          ]
        },
        options: getChartOptions("Total network data (MB)")
      }
    );

    if (status) {
      status.textContent =
        `Showing ${selectedSamples.length} of ${result.count ?? samples.length} saved readings`;
    }
  } catch (error) {
    if (status) status.textContent = `History unavailable: ${error.message}`;
    console.error("CloudPulse history:", error);
  } finally {
    if (refreshButton) refreshButton.disabled = false;
  }
}

const refreshButton = document.getElementById("refreshHealth");
if (refreshButton) refreshButton.addEventListener("click", checkHealth);

const monitorRefreshButton = document.getElementById("refreshMonitor");
if (monitorRefreshButton) {
  monitorRefreshButton.addEventListener("click", async () => {
    await loadMonitoring();
    await loadHistory();
  });
}

const historyRefreshButton = document.getElementById("refreshHistory");
if (historyRefreshButton) {
  historyRefreshButton.addEventListener("click", loadHistory);
}

const historyRange = document.getElementById("historyRange");
if (historyRange) {
  historyRange.addEventListener("change", loadHistory);
}

if (fileInput) fileInput.addEventListener("change", uploadFiles);

const logoutBtn = document.getElementById("logoutBtn");
if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    try {
      const response = await fetch(`${API_URL}/api/logout`, {
        method: "POST",
        credentials: "include"
      });

      if (response.ok) {
        window.location.replace("login.html");
      } else {
        alert("Logout failed. Please try again.");
      }
    } catch (error) {
      alert("Cannot connect to the backend.");
    }
  });
}

async function startDashboard() {
  document.body.style.visibility = "hidden";

  const authenticated = await checkLogin();
  if (!authenticated) return;

  await Promise.all([
    loadFiles(),
    checkHealth(),
    loadMonitoring(),
    loadHistory()
  ]);

  // Live metric cards refresh every 5 seconds.
  monitorTimer = window.setInterval(loadMonitoring, 5000);

  // History refreshes less frequently to avoid unnecessary requests.
  historyTimer = window.setInterval(loadHistory, 30000);
}

startDashboard();

/* ==========================================
   CLOUDPULSE ALERT CENTER INTEGRATION
   ========================================== */

let alertRefreshTimer = null;


function formatAlertDate(value) {
    if (!value) return "—";

    let timestamp = String(value).trim();

    // SQLite CURRENT_TIMESTAMP values have no timezone suffix.
    // Treat those timestamps as UTC, then display them in local time.
    const hasTimezone =
        /(?:Z|[+-]\d{2}:\d{2})$/i.test(timestamp);

    if (!timestamp.includes("T")) {
        timestamp = timestamp.replace(" ", "T");
    }

    if (!hasTimezone) {
        timestamp += "Z";
    }

    const date = new Date(timestamp);

    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return date.toLocaleString();
}


function humanizeAlertMetric(metric) {
  const labels = {
    cpu: "CPU",
    memory: "RAM",
    disk: "Disk",
    cpu_anomaly: "CPU Anomaly",
    memory_anomaly: "RAM Anomaly"
  };

  return labels[metric] || String(metric || "Unknown").replaceAll("_", " ");
}

/* Load saved CPU, RAM and disk thresholds */
async function loadAlertSettings() {
  const status = document.getElementById("alertSettingsStatus");
  const saveButton = document.getElementById("saveAlertSettings");

  if (status) status.textContent = "Loading alert settings...";

  try {
    const response = await fetch(`${API_URL}/api/alerts/settings`, {
      credentials: "include"
    });

    if (response.status === 401) {
      window.location.replace("login.html");
      return;
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Could not load settings.");
    }

    const cpu = document.getElementById("cpuThreshold");
    const memory = document.getElementById("memoryThreshold");
    const disk = document.getElementById("diskThreshold");

    if (cpu) cpu.value = data.cpu_threshold ?? 80;
    if (memory) memory.value = data.memory_threshold ?? 85;
    if (disk) disk.value = data.disk_threshold ?? 90;

    if (status) {
      status.textContent = data.updated_at
        ? `Settings loaded · Updated ${formatAlertDate(data.updated_at)}`
        : "Settings loaded successfully.";
    }
  } catch (error) {
    if (status) {
      status.textContent = `Could not load settings: ${error.message}`;
    }

    console.error("Alert settings error:", error);
  } finally {
    if (saveButton) saveButton.disabled = false;
  }
}

/* Save threshold settings to Flask */
async function saveAlertSettings(event) {
  event.preventDefault();

  const status = document.getElementById("alertSettingsStatus");
  const saveButton = document.getElementById("saveAlertSettings");

  const cpu = Number(document.getElementById("cpuThreshold")?.value);
  const memory = Number(document.getElementById("memoryThreshold")?.value);
  const disk = Number(document.getElementById("diskThreshold")?.value);

  if ([cpu, memory, disk].some(
    value => !Number.isFinite(value) || value < 1 || value > 100
  )) {
    if (status) {
      status.textContent = "Enter values from 1 to 100 for all thresholds.";
    }
    return;
  }

  if (saveButton) saveButton.disabled = true;
  if (status) status.textContent = "Saving thresholds...";

  try {
    const response = await fetch(`${API_URL}/api/alerts/settings`, {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        cpu_threshold: cpu,
        memory_threshold: memory,
        disk_threshold: disk
      })
    });

    if (response.status === 401) {
      window.location.replace("login.html");
      return;
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Could not save thresholds.");
    }

    const saved = result.settings || {};

    if (saved.cpu_threshold != null) {
      document.getElementById("cpuThreshold").value = saved.cpu_threshold;
    }

    if (saved.memory_threshold != null) {
      document.getElementById("memoryThreshold").value = saved.memory_threshold;
    }

    if (saved.disk_threshold != null) {
      document.getElementById("diskThreshold").value = saved.disk_threshold;
    }

    if (status) {
      status.textContent = result.message || "Thresholds saved successfully.";
    }

    addActivity("Updated resource alert thresholds");

    await loadMonitoring();
    await loadAlerts();
  } catch (error) {
    if (status) status.textContent = `Save failed: ${error.message}`;
    console.error("Save alert settings error:", error);
  } finally {
    if (saveButton) saveButton.disabled = false;
  }
}

/* Load active and resolved alert records */
async function loadAlerts() {
  const status = document.getElementById("alertHistoryStatus");
  const tableBody = document.getElementById("alertHistoryList");
  const filter = document.getElementById("alertFilter");

  if (!tableBody) return;

  if (status) status.textContent = "Loading alerts...";

  try {
    const selectedStatus = filter?.value || "all";

    const response = await fetch(
      `${API_URL}/api/alerts?status=${encodeURIComponent(selectedStatus)}&limit=100`,
      { credentials: "include" }
    );

    if (response.status === 401) {
      window.location.replace("login.html");
      return;
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Could not load alert history.");
    }

    const alerts = Array.isArray(result.alerts) ? result.alerts : [];

    tableBody.replaceChildren();

    if (alerts.length === 0) {
      const row = tableBody.insertRow();
      const cell = row.insertCell();

      cell.colSpan = 5;
      cell.className = "empty";

      if (selectedStatus === "active") {
        cell.textContent = "No active alerts.";
      } else if (selectedStatus === "resolved") {
        cell.textContent = "No resolved alerts found yet.";
      } else {
        cell.textContent =
          "No alerts recorded yet. Alerts appear when monitoring detects a threshold breach or anomaly.";
      }
    } else {
      alerts.forEach(alert => {
        const row = tableBody.insertRow();

        const severityCell = row.insertCell();
        const resourceCell = row.insertCell();
        const messageCell = row.insertCell();
        const statusCell = row.insertCell();
        const timeCell = row.insertCell();

        severityCell.textContent =
          String(alert.severity || "info").toUpperCase();

        severityCell.style.color =
          alert.severity === "critical" ? "#fb7185" : "#fbbf24";

        resourceCell.textContent = humanizeAlertMetric(alert.metric);
        messageCell.textContent =
          alert.message || "Resource threshold detected.";

        statusCell.textContent =
          String(alert.status || "unknown").toUpperCase();

        statusCell.style.color =
          alert.status === "active" ? "#fb7185" : "#4adea2";

        timeCell.textContent = formatAlertDate(alert.created_at);

        if (alert.resolved_at) {
          timeCell.title =
            `Resolved: ${formatAlertDate(alert.resolved_at)}`;
        }
      });
    }

    if (status) {
      status.textContent =
        `${result.active ?? 0} active · ${alerts.length} shown · ` +
        `${result.total ?? alerts.length} total alerts`;
    }
  } catch (error) {
    tableBody.replaceChildren();

    const row = tableBody.insertRow();
    const cell = row.insertCell();

    cell.colSpan = 5;
    cell.className = "empty";
    cell.textContent = "Could not load alerts. Check the backend and retry.";

    if (status) {
      status.textContent = `Alert history unavailable: ${error.message}`;
    }

    console.error("Alert history error:", error);
  }
}

/* Connect Alert Center buttons and filters */
const alertSettingsForm = document.getElementById("alertSettingsForm");

if (alertSettingsForm) {
  alertSettingsForm.addEventListener("submit", saveAlertSettings);
}

const refreshAlertsButton = document.getElementById("refreshAlerts");

if (refreshAlertsButton) {
  refreshAlertsButton.addEventListener("click", async () => {
    await loadAlertSettings();
    await loadMonitoring();
    await loadAlerts();
  });
}

const alertFilter = document.getElementById("alertFilter");

if (alertFilter) {
  alertFilter.addEventListener("change", loadAlerts);
}

/* Initialize the Alert Center after checking login */
checkLogin().then(authenticated => {
  if (!authenticated) return;

  loadAlertSettings();
  loadAlerts();

  alertRefreshTimer = window.setInterval(loadAlerts, 30000);
});
