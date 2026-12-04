import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const CONFIG = {
  PORT: process.env.PORT || 5000,
  JWT_SECRET: process.env.JWT_SECRET || "cloudpulse_secret_super_key_2026",
  DB_PATH: path.join(__dirname, "..", "db", "cloudpulse.db"),
  UPLOAD_DIR: path.join(__dirname, "..", "uploads"),
  MAX_FILE_SIZE: 16 * 1024 * 1024, // 16 MB
  USER_STORAGE_LIMIT: 50 * 1024 * 1024, // 50 MB
  SIMULATION_TICK_INTERVAL_MS: 5000, // 5 seconds
};

// Official AWS EC2 US-East-1 on-demand hourly and estimated monthly pricing (730 hrs/month)
export const EC2_PRICING = {
  "t2.nano": { vcpu: 1, memoryGb: 0.5, hourly: 0.0058, monthly: 4.23, family: "General Purpose" },
  "t3.nano": { vcpu: 2, memoryGb: 0.5, hourly: 0.0052, monthly: 3.80, family: "General Purpose" },
  "t3.micro": { vcpu: 2, memoryGb: 1.0, hourly: 0.0104, monthly: 7.59, family: "General Purpose" },
  "t3.small": { vcpu: 2, memoryGb: 2.0, hourly: 0.0208, monthly: 15.18, family: "General Purpose" },
  "t3.medium": { vcpu: 2, memoryGb: 4.0, hourly: 0.0416, monthly: 30.37, family: "General Purpose" },
  "t3.large": { vcpu: 2, memoryGb: 8.0, hourly: 0.0832, monthly: 60.74, family: "General Purpose" },
  "c5.large": { vcpu: 2, memoryGb: 4.0, hourly: 0.0850, monthly: 62.05, family: "Compute Optimized" },
  "c5.xlarge": { vcpu: 4, memoryGb: 8.0, hourly: 0.1700, monthly: 124.10, family: "Compute Optimized" },
  "r5.large": { vcpu: 2, memoryGb: 16.0, hourly: 0.1260, monthly: 91.98, family: "Memory Optimized" },
  "r5.xlarge": { vcpu: 4, memoryGb: 32.0, hourly: 0.2520, monthly: 183.96, family: "Memory Optimized" },
  "m5.large": { vcpu: 2, memoryGb: 8.0, hourly: 0.0960, monthly: 70.08, family: "General Purpose" },
};
