import { Router } from "express";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import { createRefreshToken, setRefreshCookie } from "../lib/tokens.js";

const router = Router();

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

const stateCookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax", // callback is a top-level redirect from Google, so lax works
  path: "/auth/google",
};

// Step 1: send the user to Google
router.get("/google", (_req, res) => {
  const state = crypto.randomBytes(16).toString("hex");
  res.cookie("oauth_state", state, { ...stateCookie, maxAge: 10 * 60 * 1000 });

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  res.redirect(`${GOOGLE_AUTH_URL}?${params}`);
});

// Step 2: Google sends the user back here
router.get("/google/callback", async (req, res) => {
  const frontend = process.env.FRONTEND_URL;
  const fail = (reason) => res.redirect(`${frontend}/login?error=${reason}`);

  const { code, state, error } = req.query;
  const savedState = req.cookies.oauth_state;
  res.clearCookie("oauth_state", stateCookie);

  if (error) return fail("google_denied");
  if (!code || !state || !savedState || state !== savedState)
    return fail("invalid_state");

  try {
    // exchange the code for an access token
    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: process.env.GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
  console.error("Google token error:", tokenRes.status, await tokenRes.text());
  return fail("token_exchange_failed");
}
    const { access_token } = await tokenRes.json();

    // fetch the user's profile
    const infoRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!infoRes.ok) return fail("profile_failed");
    const profile = await infoRes.json(); // { sub, email, email_verified, name }

    if (!profile.email || !profile.email_verified) return fail("email_not_verified");
    const email = profile.email.toLowerCase();

    // 1) already linked? 2) email exists? link it. 3) brand new user
    const account = await prisma.account.findUnique({
      where: {
        provider_providerAccountId: {
          provider: "google",
          providerAccountId: profile.sub,
        },
      },
    });

    let userId;
    if (account) {
      userId = account.userId;
    } else {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        await prisma.account.create({
          data: { provider: "google", providerAccountId: profile.sub, userId: existing.id },
        });
        userId = existing.id;
      } else {
        const user = await prisma.user.create({
          data: {
            name: profile.name || email.split("@")[0],
            email,
            accounts: { create: { provider: "google", providerAccountId: profile.sub } },
          },
        });
        userId = user.id;
      }
    }

    setRefreshCookie(res, await createRefreshToken(userId));
    res.redirect(`${frontend}/dashboard`);
  } catch (err) {
    console.error(err);
    fail("server_error");
  }
});

export default router;