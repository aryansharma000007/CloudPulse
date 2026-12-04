import bcrypt from "bcryptjs";
import { db } from "../db/database.js";

export class User {
  static findByEmail(email) {
    const stmt = db.prepare("SELECT * FROM users WHERE email = ?");
    return stmt.get(email.toLowerCase().trim());
  }

  static findById(id) {
    const stmt = db.prepare("SELECT id, email, created_at FROM users WHERE id = ?");
    return stmt.get(id);
  }

  static async create(email, password) {
    const cleanEmail = email.toLowerCase().trim();
    const hash = await bcrypt.hash(password, 10);
    const stmt = db.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)");
    const result = stmt.run(cleanEmail, hash);
    return { id: result.lastInsertRowid, email: cleanEmail };
  }

  static async verifyPassword(plainPassword, passwordHash) {
    return bcrypt.compare(plainPassword, passwordHash);
  }
}
