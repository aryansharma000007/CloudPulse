import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { CONFIG } from "./config/index.js";
import { initializeDatabase } from "./db/database.js";
import { CloudSimulator } from "./engine/cloudSimulator.js";

// Routes
import authRoutes from "./routes/authRoutes.js";
import cloudRoutes from "./routes/cloudRoutes.js";
import alertRoutes from "./routes/alertRoutes.js";
import finopsRoutes from "./routes/finopsRoutes.js";
import benchmarkRoutes from "./routes/benchmarkRoutes.js";
import fileRoutes from "./routes/fileRoutes.js";

const app = express();

// Initialize database schema
initializeDatabase();

// CORS configuration matching React frontend
app.use(cors({
  origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
  credentials: true
}));

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Mount API routes
app.use("/api", authRoutes);
app.use("/api", cloudRoutes);
app.use("/api", alertRoutes);
app.use("/api", finopsRoutes);
app.use("/api", benchmarkRoutes);
app.use("/api", fileRoutes);

// Health & Root endpoints
app.get("/", (req, res) => {
  res.json({
    project: "CloudPulse",
    runtime: "Node.js / Express",
    status: "running",
    message: "Welcome to CloudPulse Cloud Telemetry & FinOps Platform!"
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString() });
});

// Start Cloud Simulator background engine
CloudSimulator.start(CONFIG.SIMULATION_TICK_INTERVAL_MS);

// Start server
app.listen(CONFIG.PORT, () => {
  console.log(`
=====================================================
  ☁ CLOUDPULSE ENGINE RUNNING ON NODE.JS
  • Port: http://localhost:${CONFIG.PORT}
  • Frontend: http://localhost:5173
  • Database: SQLite (Built-in node:sqlite)
  • FinOps & ML Anomaly Detection: Active
=====================================================
  `);
});
