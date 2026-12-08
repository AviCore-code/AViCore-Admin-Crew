import { useEffect, useState } from "react";
import { readLockRecord, setInitialLockPassword, unlockWith } from "./adminTabLock.js";
import { lockPasswordProblem, MIN_LOCK_PASSWORD_LENGTH } from "./adminTabLockCrypto.js";
import "./AdminTabGate.css";

// Shown in place of the Administration pages (Settings, Crew Access, Login
// Monitor, Auto Import) until the lock password is entered in this tab.
// phase: "loading" -> "set" (no password saved yet) or "unlock" (one is saved),
// or "error" when the server could not be asked (the tab stays locked).
export default function AdminTabGate({ onUnlock }) {
  const [phase, setPhase] = useState("loading");
  const [loadError, setLoadError] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setPhase("loading");
    setLoadError("");
    try {
      const record = await readLockRecord();
      setPhase(record ? "unlock" : "set");
    } catch (err) {
      setLoadError(err.message || "Could not reach the server.");
      setPhase("error");
    }
  }

  useEffect(() => { load(); }, []);

  async function handleUnlock(e) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const res = await unlockWith(password);
      if (res.ok) { onUnlock(); return; }
      if (res.reason === "not-set") { setPhase("set"); return; }
      setMessage("Wrong password. Try again.");
      setPassword("");
    } catch (err) {
      setMessage(err.message || "Could not check the password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSet(e) {
    e.preventDefault();
    const problem = lockPasswordProblem(password, confirm);
    if (problem) { setMessage(problem); return; }
    setBusy(true);
    setMessage("");
    try {
      await setInitialLockPassword(password);
      onUnlock();
    } catch (err) {
      setMessage(err.message || "Could not save the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-tab-gate">
      <div className="admin-tab-gate-card">
        <div className="admin-tab-gate-icon" aria-hidden="true">🔒</div>
        <h2>Administration is locked</h2>

        {phase === "loading" && <p className="admin-tab-gate-copy">Checking the lock…</p>}

        {phase === "error" && (
          <>
            <p className="admin-tab-gate-copy">The lock could not be checked: {loadError}</p>
            <button type="button" className="admin-tab-gate-primary" onClick={load}>Try again</button>
          </>
        )}

        {phase === "unlock" && (
          <form onSubmit={handleUnlock}>
            <p className="admin-tab-gate-copy">Enter the lock password to open Administration.</p>
            <label>
              <span>Lock password</span>
              <input type="password" autoComplete="off" value={password} autoFocus
                onChange={(e) => { setPassword(e.target.value); setMessage(""); }} />
            </label>
            {message && <p className="admin-tab-gate-message">{message}</p>}
            <button type="submit" className="admin-tab-gate-primary" disabled={busy || !password}>
              {busy ? "Checking…" : "Unlock"}
            </button>
          </form>
        )}

        {phase === "set" && (
          <form onSubmit={handleSet}>
            <p className="admin-tab-gate-copy">
              No lock password is set yet, so Administration stays closed. Set one now
              (at least {MIN_LOCK_PASSWORD_LENGTH} characters). It applies to every browser.
            </p>
            <label>
              <span>New lock password</span>
              <input type="password" autoComplete="new-password" value={password} autoFocus
                onChange={(e) => { setPassword(e.target.value); setMessage(""); }} />
            </label>
            <label>
              <span>Confirm password</span>
              <input type="password" autoComplete="new-password" value={confirm}
                onChange={(e) => { setConfirm(e.target.value); setMessage(""); }} />
            </label>
            {message && <p className="admin-tab-gate-message">{message}</p>}
            <button type="submit" className="admin-tab-gate-primary" disabled={busy || !password || !confirm}>
              {busy ? "Saving…" : "Set password and open"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
