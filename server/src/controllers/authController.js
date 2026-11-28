/**
 * PrePilot 2.0 Auth Controller
 */
import bcrypt from "bcryptjs";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { store } from "../db/store.js";
import { generateToken } from "../middleware/auth.js";

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_STATE_COOKIE = "prepilot_google_state";
const GOOGLE_STATE_PATH = "/api/auth/google";
const GOOGLE_STATE_MAX_AGE = 5 * 60 * 1000;
const googleOAuthClient = new OAuth2Client();

function publicUser(user) {
  return {
    user_id: user.user_id,
    name: user.name,
    email: user.email,
    google_linked: Boolean(user.google_sub)
  };
}

function hasOnlyKeys(value, allowedKeys) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every((key) => allowedKeys.includes(key));
}

function getCookie(req, name) {
  const cookies = req.headers.cookie?.split(";") || [];
  const entry = cookies.find((cookie) => cookie.trim().startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.trim().slice(name.length + 1)) : "";
}

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function clearGoogleState(res) {
  res.clearCookie(GOOGLE_STATE_COOKIE, {
    httpOnly: true,
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    secure: process.env.NODE_ENV === "production",
    path: GOOGLE_STATE_PATH
  });
}

export async function verifyGoogleIdentity(credential, expectedState, client = googleOAuthClient) {
  if (
    typeof credential !== "string" ||
    credential.length > 8192 ||
    credential.split(".").length !== 3 ||
    typeof expectedState !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(expectedState)
  ) {
    throw Object.assign(new Error("Invalid Google sign-in response."), { status: 401 });
  }

  let ticket;
  try {
    ticket = await client.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID
    });
  } catch (error) {
    const unavailable = error.code === "ECONNRESET" ||
      error.code === "ECONNREFUSED" ||
      ["ETIMEDOUT", "ECONNABORTED", "ENOTFOUND", "EAI_AGAIN"].includes(error.code) ||
      error.response?.status >= 500;
    throw Object.assign(
      new Error(unavailable
        ? "Google sign-in is temporarily unavailable. Please try again."
        : "Google could not verify this sign-in. Please try again."),
      { status: unavailable ? 503 : 401 }
    );
  }
  const payload = ticket.getPayload();
  if (
    !payload ||
    !["accounts.google.com", "https://accounts.google.com"].includes(payload.iss) ||
    payload.aud !== GOOGLE_CLIENT_ID ||
    payload.email_verified !== true ||
    typeof payload.email !== "string" ||
    typeof payload.sub !== "string" ||
    !safeEqual(payload.nonce, expectedState)
  ) {
    throw Object.assign(
      new Error("Google could not verify this account. Try again with a verified Google email."),
      { status: 401 }
    );
  }

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim().slice(0, 120)
      : payload.email.trim().split("@")[0]
  };
}

export function getOrCreateGoogleUser(identity) {
  const linkedUser = store.findUserByGoogleSub(identity.sub);
  if (linkedUser) return { user: linkedUser, created: false };

  if (store.findUserByEmail(identity.email)) {
    throw Object.assign(new Error(
      "An account already uses this email. Sign in with your password first, then link Google from your profile."
    ), { status: 409 });
  }

  const user = {
    user_id: `usr_${randomUUID()}`,
    name: identity.name,
    email: identity.email,
    google_sub: identity.sub,
    password_hash: null,
    created_at: new Date().toISOString()
  };
  if (!store.createUser(user)) {
    throw Object.assign(new Error(
      "An account already uses this email or Google identity. Sign in with your existing method."
    ), { status: 409 });
  }
  return { user, created: true };
}

export async function verifyAndLinkGoogleAccount(userId, password, identity) {
  const user = store.findUserById(userId);
  if (!user || typeof user.password_hash !== "string" || typeof password !== "string") {
    throw Object.assign(new Error(
      "Sign in with your password before linking a Google account."
    ), { status: 403 });
  }
  if (!await bcrypt.compare(password, user.password_hash)) {
    throw Object.assign(new Error("Your password could not be verified."), { status: 403 });
  }
  if (identity.email !== user.email.toLowerCase()) {
    throw Object.assign(new Error(
      "The verified Google email must match the email on your PrePilot account."
    ), { status: 409 });
  }

  const linked = store.linkGoogleAccount(user.user_id, identity.sub);
  if (!linked) {
    throw Object.assign(new Error(
      "This Google account is already linked to another PrePilot account or a different Google account is already linked."
    ), { status: 409 });
  }
  return publicUser(linked);
}

function consumeGoogleState(req, res, submittedState) {
  const cookieState = getCookie(req, GOOGLE_STATE_COOKIE);
  clearGoogleState(res);
  const allowedOrigins = (process.env.FRONTEND_ORIGINS ||
    "http://127.0.0.1:5173,http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim());
  if (!allowedOrigins.includes(req.headers.origin) || !safeEqual(cookieState, submittedState)) {
    throw Object.assign(new Error("Google sign-in expired or could not be verified. Please try again."), {
      status: 403
    });
  }
}

export function googleConfig(req, res) {
  return res.json({
    success: true,
    enabled: Boolean(GOOGLE_CLIENT_ID),
    client_id: GOOGLE_CLIENT_ID || null
  });
}

export function googleState(req, res) {
  if (!GOOGLE_CLIENT_ID) {
    return res.status(503).json({
      success: false,
      error: "Google sign-in is not configured. Use email and password instead."
    });
  }
  const allowedOrigins = (process.env.FRONTEND_ORIGINS ||
    "http://127.0.0.1:5173,http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim());
  if (!allowedOrigins.includes(req.headers.origin)) {
    return res.status(403).json({
      success: false,
      error: "Google sign-in must be started from the PrePilot application."
    });
  }

  const state = randomBytes(32).toString("base64url");
  res.cookie(GOOGLE_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: GOOGLE_STATE_MAX_AGE,
    path: GOOGLE_STATE_PATH
  });
  return res.json({ success: true, state });
}

export async function register(req, res) {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, error: "Name, email, and password are required." });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, error: "Password must be at least 6 characters long." });
    }

    const existing = store.findUserByEmail(email);
    if (existing) {
      return res.status(409).json({ success: false, error: "An account with this email already exists." });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);
    const user_id = `usr_${randomUUID()}`;

    const newUser = {
      user_id,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password_hash,
      created_at: new Date().toISOString()
    };

    if (!store.createUser(newUser)) {
      return res.status(409).json({ success: false, error: "An account with this email already exists." });
    }

    const token = generateToken({
      user_id: newUser.user_id,
      email: newUser.email,
      name: newUser.name
    });

    return res.status(201).json({
      success: true,
      message: "Registration successful.",
      token,
      user: {
        user_id: newUser.user_id,
        name: newUser.name,
        email: newUser.email,
        google_linked: false
      }
    });
  } catch (err) {
    console.error("Registration error:", err);
    return res.status(500).json({ success: false, error: "Internal server error during registration." });
  }
}

export async function login(req, res) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: "Email and password are required." });
    }

    const user = store.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ success: false, error: "Invalid email or password." });
    }

    const isMatch = typeof user.password_hash === "string" &&
      await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: "Invalid email or password." });
    }

    const token = generateToken({
      user_id: user.user_id,
      email: user.email,
      name: user.name
    });

    return res.json({
      success: true,
      message: "Login successful.",
      token,
      user: {
        ...publicUser(user)
      }
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ success: false, error: "Internal server error during login." });
  }
}

export async function googleLogin(req, res) {
  try {
    if (!GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        success: false,
        error: "Google sign-in is not configured. Use email and password instead."
      });
    }
    if (!hasOnlyKeys(req.body, ["credential", "state"])) {
      clearGoogleState(res);
      return res.status(400).json({ success: false, error: "Invalid Google sign-in request." });
    }

    consumeGoogleState(req, res, req.body.state);
    const identity = await verifyGoogleIdentity(req.body.credential, req.body.state);
    const { user, created } = getOrCreateGoogleUser(identity);
    if (!created) {
      const token = generateToken({
        user_id: user.user_id,
        email: user.email,
        name: user.name
      });
      return res.json({ success: true, message: "Google sign-in successful.", token, user: publicUser(user) });
    }

    const token = generateToken({
      user_id: user.user_id,
      email: user.email,
      name: user.name
    });
    return res.status(201).json({
      success: true,
      message: "Google registration successful.",
      token,
      user: publicUser(user)
    });
  } catch (error) {
    const status = error.status || 503;
    if (status >= 500) console.error("Google sign-in error:", error);
    return res.status(status).json({
      success: false,
      error: status === 401 || status === 403 || status === 409 || status === 503
        ? error.message
        : "Google sign-in could not be completed. Please try again."
    });
  }
}

export async function linkGoogleAccount(req, res) {
  try {
    if (!GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        success: false,
        error: "Google sign-in is not configured. Try again later."
      });
    }
    if (!hasOnlyKeys(req.body, ["credential", "state", "password"])) {
      clearGoogleState(res);
      return res.status(400).json({ success: false, error: "Invalid Google account-link request." });
    }

    consumeGoogleState(req, res, req.body.state);
    const identity = await verifyGoogleIdentity(req.body.credential, req.body.state);
    const user = await verifyAndLinkGoogleAccount(req.user.user_id, req.body.password, identity);
    return res.json({ success: true, message: "Google account linked.", user });
  } catch (error) {
    const status = error.status || 503;
    if (status >= 500) console.error("Google account-link error:", error);
    return res.status(status).json({
      success: false,
      error: status === 401 || status === 403 || status === 409 || status === 503
        ? error.message
        : "Google account could not be linked. Please try again."
    });
  }
}

export function me(req, res) {
  const user = store.findUserById(req.user.user_id);
  if (!user) {
    return res.status(404).json({ success: false, error: "User profile not found." });
  }

  return res.json({
    success: true,
    user: {
      user_id: user.user_id,
      name: user.name,
      email: user.email,
      created_at: user.created_at,
      google_linked: Boolean(user.google_sub)
    }
  });
}
