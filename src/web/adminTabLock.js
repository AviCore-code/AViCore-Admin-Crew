// Shared storage for the Administration tab lock (web admin build only).
// The lock record sits in the shared settings table, so one password protects
// the tab on every browser. Reads go to the server when online (see
// offlineWrap.js), so a null here means the server has no lock record yet.
import { getSetting, saveSetting } from "../services/webDatabase.js";
import { makeLockRecord, checkLockPassword } from "./adminTabLockCrypto.js";

export const ADMIN_TAB_LOCK_KEY = "admin_web_tab_lock";

// Which tab was unlocked is remembered per browser tab, not per device, so a
// refresh keeps it open and closing the tab or signing out locks it again.
export const ADMIN_TAB_UNLOCK_FLAG = "avicore_admin_tab_unlocked";

export async function readLockRecord() {
  const record = await getSetting(ADMIN_TAB_LOCK_KEY);
  return record || null;
}

// Sets the password for the first time. Refuses to overwrite an existing
// record: changing it needs changeLockPassword with the current password.
export async function setInitialLockPassword(password) {
  const existing = await readLockRecord();
  if (existing) throw new Error("A lock password is already set. Use Change password instead.");
  await saveSetting(ADMIN_TAB_LOCK_KEY, await makeLockRecord(password));
}

export async function unlockWith(password) {
  const record = await readLockRecord();
  if (!record) return { ok: false, reason: "not-set" };
  const ok = await checkLockPassword(record, password);
  return ok ? { ok: true } : { ok: false, reason: "wrong" };
}

export async function changeLockPassword(currentPassword, nextPassword) {
  const record = await readLockRecord();
  if (!record) throw new Error("No lock password is set yet.");
  if (!(await checkLockPassword(record, currentPassword))) {
    throw new Error("The current password is wrong.");
  }
  await saveSetting(ADMIN_TAB_LOCK_KEY, await makeLockRecord(nextPassword));
}
