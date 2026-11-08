import { useState } from "react";
import { api } from "../api";
import { t } from "../i18n";
import { Icon } from "../ui";
import { LogoMark } from "../landing/art";

export function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await api.post("/api/login", { password });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit}>
        <div className="brand" style={{ height: "auto", padding: 0, marginBottom: 20 }}>
          <LogoMark size={28} /><span>Lenzo</span>
        </div>
        <h1 style={{ marginBottom: 6 }}>{t("Anmelden")}</h1>
        <p className="muted small" style={{ margin: "0 0 18px" }}>{t("Dieses Dashboard ist mit einem Passwort geschützt.")}</p>
        <label className="field">
          <span className="label">{t("Passwort")}</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!error || undefined} aria-describedby={error ? "login-error" : undefined} autoFocus required />
        </label>
        {error && <div className="error-box" id="login-error" role="alert" style={{ marginTop: 12 }}>{error}</div>}
        <button className="btn primary" type="submit" disabled={busy || !password} style={{ width: "100%", justifyContent: "center", marginTop: 16, height: 40 }}>
          {busy ? <span className="spinner" /> : t("Anmelden")}
        </button>
      </form>
    </div>
  );
}
