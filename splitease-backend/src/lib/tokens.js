import crypto from "crypto";
import jwt from "jsonwebtoken";
import { prisma } from "./prisma.js";

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const isProd = process.env.NODE_ENV === "production";

const cookieOptions = {
  httpOnly: true,
  secure: isProd,                    // https only in production
  sameSite: isProd ? "none" : "lax", // "none" needed when frontend and API are on different domains
  path: "/auth",                     // cookie is only sent to /auth/* routes
};

export const signAccessToken = (userId) =>
  jwt.sign({ sub: userId }, process.env.JWT_ACCESS_SECRET, { expiresIn: "15m" });

export const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

// creates a refresh token row and returns the raw token (client is the prisma client or a transaction)
export async function createRefreshToken(userId, client = prisma) {
  const token = crypto.randomBytes(48).toString("hex");
  await client.refreshToken.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });
  return token;
}

export const setRefreshCookie = (res, token) =>
  res.cookie("refreshToken", token, { ...cookieOptions, maxAge: REFRESH_TTL_MS });

export const clearRefreshCookie = (res) =>
  res.clearCookie("refreshToken", cookieOptions);