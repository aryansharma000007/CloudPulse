import express from "express";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { Instance } from "../models/Instance.js";
import { CONFIG } from "../config/index.js";

const router = express.Router();

export function requireAuth(req, res, next) {
  const token = req.cookies?.cloudpulse_token || req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ error: "Please sign in first." });
  }

  try {
    const decoded = jwt.verify(token, CONFIG.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Session expired. Please sign in again." });
  }
}

router.post("/register", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || typeof email !== "string" || !email.includes("@")) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (!password || typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const existing = User.findByEmail(email);
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const newUser = await User.create(email, password);
    // Seed default cloud instances for this user
    Instance.seedDefaultInstances(newUser.id);

    return res.status(201).json({ message: "Account created successfully. You can now sign in." });
  } catch (err) {
    console.error("Registration error:", err);
    return res.status(500).json({ error: "Internal server error." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const user = User.findByEmail(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const match = await User.verifyPassword(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    // Ensure cloud instances exist
    Instance.seedDefaultInstances(user.id);

    // Sign JWT
    const token = jwt.sign(
      { id: user.id, email: user.email },
      CONFIG.JWT_SECRET,
      { expiresIn: "7d" }
    );

    // Set HTTP-only cookie
    res.cookie("cloudpulse_token", token, {
      httpOnly: true,
      secure: false, // Localhost dev
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.json({
      message: "Login successful.",
      user: { id: user.id, email: user.email },
      token
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Internal server error." });
  }
});

router.get("/me", requireAuth, (req, res) => {
  return res.json({ user: { id: req.user.id, email: req.user.email } });
});

router.post("/logout", (req, res) => {
  res.clearCookie("cloudpulse_token");
  return res.json({ message: "Logged out successfully." });
});

export default router;
