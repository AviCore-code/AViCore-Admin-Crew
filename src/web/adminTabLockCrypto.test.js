import { describe, expect, it } from "vitest";
import {
  LOCK_ALG,
  LOCK_ITERATIONS,
  checkLockPassword,
  lockPasswordProblem,
  makeLockRecord,
} from "./adminTabLockCrypto.js";

describe("Administration lock password", () => {
  it("accepts the right password and rejects a wrong one", async () => {
    const record = await makeLockRecord("P@ssw0rd-test");
    expect(await checkLockPassword(record, "P@ssw0rd-test")).toBe(true);
    expect(await checkLockPassword(record, "P@ssw0rd-tesT")).toBe(false);
    expect(await checkLockPassword(record, "")).toBe(false);
  });

  it("never stores the password itself and salts each record", async () => {
    const a = await makeLockRecord("same-password");
    const b = await makeLockRecord("same-password");
    expect(JSON.stringify(a)).not.toContain("same-password");
    expect(a.alg).toBe(LOCK_ALG);
    expect(a.iterations).toBe(LOCK_ITERATIONS);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it("treats a missing or unknown record as not unlocked", async () => {
    expect(await checkLockPassword(null, "anything")).toBe(false);
    expect(await checkLockPassword({ alg: "md5", salt: "", hash: "" }, "anything")).toBe(false);
  });

  it("requires at least 8 characters and a matching confirmation", () => {
    expect(lockPasswordProblem("short", "short")).toMatch(/at least 8/);
    expect(lockPasswordProblem("longenough", "different")).toMatch(/do not match/);
    expect(lockPasswordProblem("longenough", "longenough")).toBeNull();
  });
});
