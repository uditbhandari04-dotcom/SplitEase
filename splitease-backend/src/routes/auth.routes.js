import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { auth } from "../middleware/auth.js";
import {
  signAccessToken,
  hashToken,
  createRefreshToken,
  setRefreshCookie,
  clearRefreshCookie,
} from "../lib/tokens.js";

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
});
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ errors: parsed.error.flatten().fieldErrors });

  const { name, email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  const exists = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (exists) return res.status(409).json({ message: "Email already registered" });

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { name, email: normalizedEmail, passwordHash },
    select: { id: true, name: true, email: true },
  });

  setRefreshCookie(res, await createRefreshToken(user.id));
  res.status(201).json({ user, accessToken: signAccessToken(user.id) });
});

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ errors: parsed.error.flatten().fieldErrors });

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });

  const valid = user?.passwordHash && (await bcrypt.compare(password, user.passwordHash));
  if (!valid) return res.status(401).json({ message: "Invalid email or password" });

  setRefreshCookie(res, await createRefreshToken(user.id));
  res.json({
    user: { id: user.id, name: user.name, email: user.email },
    accessToken: signAccessToken(user.id),
  });
});

router.post("/refresh", async (req, res) => {
  const token = req.cookies.refreshToken;
  if (!token) return res.status(401).json({ message: "No refresh token" });

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });

  if (!stored) {
    clearRefreshCookie(res);
    return res.status(401).json({ message: "Invalid refresh token" });
  }

  // a revoked token being used again means it was probably stolen: kill every session
  if (stored.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    clearRefreshCookie(res);
    return res.status(401).json({ message: "Token reuse detected, please log in again" });
  }

  if (stored.expiresAt < new Date()) {
    clearRefreshCookie(res);
    return res.status(401).json({ message: "Refresh token expired" });
  }

  // rotate: revoke the old token and create a new one atomically
  const newToken = await prisma.$transaction(async (tx) => {
    await tx.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    return createRefreshToken(stored.userId, tx);
  });

  setRefreshCookie(res, newToken);
  res.json({ accessToken: signAccessToken(stored.userId) });
});

router.post("/logout", async (req, res) => {
  const token = req.cookies.refreshToken;
  if (token) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  clearRefreshCookie(res);
  res.json({ message: "Logged out" });
});

// log out from every device
router.post("/logout-all", auth, async (req, res) => {
  await prisma.refreshToken.updateMany({
    where: { userId: req.user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  clearRefreshCookie(res);
  res.json({ message: "Logged out from all devices" });
});

router.get("/me", auth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { id: true, name: true, email: true },
  });
  res.json({ user });
});

export default router;