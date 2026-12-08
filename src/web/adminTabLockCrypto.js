// Password hashing for the Administration tab lock (web admin build).
// Pure functions only - no network, no Supabase - so they can be unit-tested.
// The password itself is never stored: only a random salt and a PBKDF2-SHA256
// hash of it, in the record that adminTabLock.js saves.

export const LOCK_ALG = "PBKDF2-SHA256";
export const LOCK_ITERATIONS = 310000;
export const MIN_LOCK_PASSWORD_LENGTH = 8;

const encoder = new TextEncoder();

function toBase64(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(String(text || ""));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(String(password || "")), "PBKDF2", false, ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256,
  );
  return new Uint8Array(bits);
}

// Returns the record to store: { alg, iterations, salt, hash } (base64 for bytes).
export async function makeLockRecord(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, LOCK_ITERATIONS);
  return { alg: LOCK_ALG, iterations: LOCK_ITERATIONS, salt: toBase64(salt), hash: toBase64(hash) };
}

// True only when the record exists, uses the known algorithm, and the password matches.
export async function checkLockPassword(record, password) {
  if (!record || record.alg !== LOCK_ALG || !record.salt || !record.hash) return false;
  const expected = fromBase64(record.hash);
  const actual = await derive(password, fromBase64(record.salt), Number(record.iterations) || LOCK_ITERATIONS);
  if (actual.length !== expected.length) return false;
  // Compare every byte so the time taken does not reveal where a mismatch is.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

// Returns a message for the user, or null when the new password is acceptable.
export function lockPasswordProblem(next, confirm) {
  if (!next || next.length < MIN_LOCK_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_LOCK_PASSWORD_LENGTH} characters.`;
  }
  if (next !== confirm) return "The two passwords do not match.";
  return null;
}
