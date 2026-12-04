import express from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { requireAuth } from "./authRoutes.js";
import { db } from "../db/database.js";
import { CONFIG } from "../config/index.js";

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const userDir = path.join(CONFIG.UPLOAD_DIR, String(req.user.id));
    if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true });
    cb(null, userDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const unique = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}${ext}`;
    cb(null, unique);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: CONFIG.MAX_FILE_SIZE }
});

router.get("/files", requireAuth, (req, res) => {
  const files = db.prepare(`
    SELECT id, original_name, size, uploaded_at 
    FROM files WHERE user_id = ? ORDER BY id DESC
  `).all(req.user.id);

  return res.json({ files });
});

router.post("/files", requireAuth, upload.single("file"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "Choose a file to upload." });
  }

  // Check 50MB user storage quota
  const totalUsed = db.prepare(`
    SELECT COALESCE(SUM(size), 0) as total FROM files WHERE user_id = ?
  `).get(req.user.id).total;

  if (totalUsed + req.file.size > CONFIG.USER_STORAGE_LIMIT) {
    fs.unlinkSync(req.file.path);
    return res.status(413).json({ error: "Storage limit reached. Your account has a 50 MB quota." });
  }

  const stmt = db.prepare(`
    INSERT INTO files (user_id, original_name, stored_name, size)
    VALUES (?, ?, ?, ?)
  `);
  const result = stmt.run(req.user.id, req.file.originalname, req.file.filename, req.file.size);

  return res.status(201).json({
    message: "File uploaded successfully.",
    file: {
      id: result.lastInsertRowid,
      name: req.file.originalname,
      size: req.file.size
    }
  });
});

router.get("/files/:id/download", requireAuth, (req, res) => {
  const file = db.prepare(`
    SELECT original_name, stored_name FROM files WHERE id = ? AND user_id = ?
  `).get(req.params.id, req.user.id);

  if (!file) {
    return res.status(404).json({ error: "File not found." });
  }

  const filePath = path.join(CONFIG.UPLOAD_DIR, String(req.user.id), file.stored_name);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found on disk." });
  }

  return res.download(filePath, file.original_name);
});

router.delete("/files/:id", requireAuth, (req, res) => {
  const file = db.prepare(`
    SELECT stored_name FROM files WHERE id = ? AND user_id = ?
  `).get(req.params.id, req.user.id);

  if (!file) {
    return res.status(404).json({ error: "File not found." });
  }

  db.prepare("DELETE FROM files WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);

  const filePath = path.join(CONFIG.UPLOAD_DIR, String(req.user.id), file.stored_name);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  return res.json({ message: "File deleted successfully." });
});

export default router;
