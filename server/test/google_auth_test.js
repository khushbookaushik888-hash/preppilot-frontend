import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";

const testDataDir = mkdtempSync(path.join(os.tmpdir(), "prepilot-google-auth-"));
const clientId = "isolated-google-client.apps.googleusercontent.com";
const jwtSecret = "phase-two-f-test-jwt-secret-with-enough-strength-2026";
process.env.PREPILOT_DB_FILE = path.join(testDataDir, "isolated-db.json");
process.env.JWT_SECRET = jwtSecret;
process.env.GOOGLE_CLIENT_ID = clientId;
process.env.FRONTEND_ORIGINS = "http://127.0.0.1:5173";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otherKeyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const googleClient = new OAuth2Client();
googleClient.getFederatedSignonCertsAsync = async () => ({
  certs: { "isolated-test-key": publicKey.export({ type: "spki", format: "pem" }) }
});

const [
  { getOrCreateGoogleUser, verifyAndLinkGoogleAccount, verifyGoogleIdentity, register, login, me },
  { requireAuth },
  { store }
] = await Promise.all([
  import("../src/controllers/authController.js"),
  import("../src/middleware/auth.js"),
  import("../src/db/store.js")
]);

function makeToken(overrides = {}, signingKey = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign({
    iss: "https://accounts.google.com",
    aud: clientId,
    sub: "google-subject-001",
    email: "candidate@example.test",
    email_verified: true,
    name: "Test Candidate",
    nonce: "A".repeat(43),
    iat: now,
    exp: now + 3600,
    ...overrides
  }, signingKey, { algorithm: "RS256", keyid: "isolated-test-key" });
}

function responseCapture() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

async function expectInvalidToken(token, state = "A".repeat(43), client = googleClient) {
  await assert.rejects(verifyGoogleIdentity(token, state, client));
}

async function run() {
  const state = "A".repeat(43);
  const validToken = makeToken({ nonce: state });
  const identity = await verifyGoogleIdentity(validToken, state, googleClient);
  assert.deepEqual(identity, {
    sub: "google-subject-001",
    email: "candidate@example.test",
    name: "Test Candidate"
  });

  await expectInvalidToken(makeToken({ aud: "another-client.apps.googleusercontent.com", nonce: state }));
  await expectInvalidToken(makeToken({ exp: Math.floor(Date.now() / 1000) - 600, nonce: state }));
  await expectInvalidToken(makeToken({ email_verified: false, nonce: state }));
  await expectInvalidToken(makeToken({ iss: "https://attacker.example", nonce: state }));
  await expectInvalidToken(validToken, "B".repeat(43));
  await expectInvalidToken(makeToken({}, otherKeyPair.privateKey));
  await assert.rejects(
    verifyGoogleIdentity(validToken, state, {
      verifyIdToken: async () => {
        throw Object.assign(new Error("network unavailable"), { code: "ECONNRESET" });
      }
    }),
    (error) => error.status === 503
  );
  await assert.rejects(
    verifyGoogleIdentity("malformed", state, googleClient),
    (error) => error.status === 401
  );

  const googleUser = getOrCreateGoogleUser(identity);
  assert.equal(googleUser.created, true);
  assert.equal(googleUser.user.password_hash, null);
  assert.equal(googleUser.user.role, undefined);
  assert.equal(getOrCreateGoogleUser(identity).created, false);
  assert.equal(store.findUserByGoogleSub(identity.sub).user_id, googleUser.user.user_id);

  const passwordResponse = responseCapture();
  await register({
    body: {
      name: "Password Candidate",
      email: "password@example.test",
      password: "A-secure-test-password-2026",
      role: "hr"
    }
  }, passwordResponse);
  assert.equal(passwordResponse.statusCode, 201);
  const passwordUser = store.findUserByEmail("password@example.test");
  assert.equal(passwordUser.role, undefined, "Registration must not assign client-supplied roles.");
  assert.equal(passwordResponse.body.user.role, undefined);
  assert.equal(jwt.verify(passwordResponse.body.token, jwtSecret).role, undefined);

  const passwordLogin = responseCapture();
  await login({
    body: { email: "password@example.test", password: "A-secure-test-password-2026" }
  }, passwordLogin);
  assert.equal(passwordLogin.statusCode, 200);
  assert.equal(jwt.verify(passwordLogin.body.token, jwtSecret).user_id, passwordUser.user_id);

  const linkIdentity = await verifyGoogleIdentity(makeToken({
    sub: "google-subject-002",
    email: "password@example.test",
    name: "Password Candidate",
    nonce: state
  }), state, googleClient);
  assert.throws(() => getOrCreateGoogleUser({
    ...identity,
    sub: "a-different-google-subject"
  }), (error) => error.status === 409);

  await assert.rejects(
    verifyAndLinkGoogleAccount(passwordUser.user_id, "incorrect-password", {
      ...linkIdentity
    }),
    (error) => error.status === 403
  );
  await assert.rejects(
    verifyAndLinkGoogleAccount(passwordUser.user_id, "A-secure-test-password-2026", {
      ...linkIdentity,
      email: "someone-else@example.test"
    }),
    (error) => error.status === 409
  );
  const linkedUser = await verifyAndLinkGoogleAccount(
    passwordUser.user_id,
    "A-secure-test-password-2026",
    linkIdentity
  );
  assert.equal(linkedUser.google_linked, true);
  assert.equal(store.findUserByGoogleSub(linkIdentity.sub).user_id, passwordUser.user_id);

  const secondPasswordResponse = responseCapture();
  await register({
    body: {
      name: "Second Candidate",
      email: "second@example.test",
      password: "A-secure-test-password-2026"
    }
  }, secondPasswordResponse);
  await assert.rejects(
    verifyAndLinkGoogleAccount(
      secondPasswordResponse.body.user.user_id,
      "A-secure-test-password-2026",
      { ...linkIdentity, email: "second@example.test" }
    ),
    (error) => error.status === 409
  );

  const googlePasswordLogin = responseCapture();
  await login({
    body: { email: googleUser.user.email, password: "A-secure-test-password-2026" }
  }, googlePasswordLogin);
  assert.equal(googlePasswordLogin.statusCode, 401, "Google-only accounts must not have a password login.");

  const profileResponse = responseCapture();
  me({ user: { user_id: passwordUser.user_id } }, profileResponse);
  assert.equal(profileResponse.statusCode, 200);
  assert.equal(profileResponse.body.user.google_linked, true);
  assert.equal(profileResponse.body.user.password_hash, undefined);
  assert.equal(profileResponse.body.user.google_sub, undefined);

  let middlewarePassed = false;
  requireAuth({
    headers: { authorization: `Bearer ${passwordLogin.body.token}` }
  }, responseCapture(), () => { middlewarePassed = true; });
  assert.equal(middlewarePassed, true);

  const unauthenticated = responseCapture();
  requireAuth({ headers: {} }, unauthenticated, () => {
    throw new Error("Missing token must not pass authentication.");
  });
  assert.equal(unauthenticated.statusCode, 401);

  console.log("Google auth tests passed: signed token verification, issuer/audience/expiry/email/nonce checks, identity conflicts, verified account linking, passwordless Google users, role protection, and JWT middleware.");
}

run().catch((error) => {
  console.error("Google auth test failed:", error);
  process.exitCode = 1;
}).finally(() => {
  rmSync(testDataDir, { recursive: true, force: true });
});
