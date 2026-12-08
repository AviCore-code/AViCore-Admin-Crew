import { useEffect, useState } from "react";
import { readLockRecord, changeLockPassword, setInitialLockPassword } from "../../web/adminTabLock.js";
import { lockPasswordProblem, MIN_LOCK_PASSWORD_LENGTH } from "../../web/adminTabLockCrypto.js";

// Admin Setting -> Administration lock (web/admin build only).
// Changes the password that opens the Administration section. The section is
// behind this same lock, so the panel is only reachable once it is unlocked.
export default function AdminTabLockPanel() {
  const [isSet, setIsSet] = useState(null);   // null = still loading
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    readLockRecord()
      .then((record) => setIsSet(!!record))
      .catch((err) => { setIsSet(null); setMsg({ ok: false, text: err.message }); });
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    setMsg(null);
    const problem = lockPasswordProblem(next, confirm);
    if (problem) { setMsg({ ok: false, text: problem }); return; }
    setSaving(true);
    try {
      if (isSet) await changeLockPassword(current, next);
      else await setInitialLockPassword(next);
      setIsSet(true);
      setCurrent(""); setNext(""); setConfirm("");
      setMsg({ ok: true, text: "Administration lock password saved. It applies to every browser." });
    } catch (err) {
      setMsg({ ok: false, text: err.message || "Could not save the password." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-card settings-card-wide">
      <h2>Administration Lock</h2>
      <p className="settings-detail">
        The Administration pages (Settings, Crew Access, Login Monitor, Auto Import) open only after
        this password is entered. The other pages stay open. Only a one-way hash is stored.
      </p>
      <div className={`settings-status settings-status-${isSet ? "on" : "off"}`}>
        {isSet === null ? "Checking…" : isSet ? "✓ Lock password is set" : "⚠ No lock password set - Administration stays locked until one is set"}
      </div>
      <form onSubmit={handleSave} className="settings-detail" style={{ display: "grid", gap: "10px", maxWidth: "420px" }}>
        {isSet && (
          <label className="settings-field">
            <span>Current password</span>
            <input type="password" autoComplete="off" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </label>
        )}
        <label className="settings-field">
          <span>{isSet ? "New password" : "Set password"}</span>
          <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} placeholder={`At least ${MIN_LOCK_PASSWORD_LENGTH} characters`} />
        </label>
        <label className="settings-field">
          <span>Confirm password</span>
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <div>
          <button type="submit" disabled={saving || isSet === null || !next || !confirm || (isSet && !current)}>
            {saving ? "Saving…" : isSet ? "Change password" : "Set password"}
          </button>
        </div>
        {msg && <p className={msg.ok ? "settings-status settings-status-on" : "settings-status settings-status-off"}>{msg.text}</p>}
      </form>
    </div>
  );
}
