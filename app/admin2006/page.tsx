"use client";

import { useEffect, useState } from "react";

/** The door to the admin console: a passcode, then straight on to /admin2006/console. It shows no customer data. */
const CONSOLE = "/admin2006/console";

export default function AdminDoorPage() {
  const [checking, setChecking] = useState(true);
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    fetch("/api/admin/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .catch(() => ({ authenticated: false }))
      .then((data) => {
        if (gone) return;
        if (data.authenticated) window.location.replace(CONSOLE);
        else setChecking(false);
      });
    return () => {
      gone = true;
    };
  }, []);

  const open = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      if (res.ok) {
        window.location.replace(CONSOLE);
        return;
      }
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "That did not work. Try again.");
    } catch {
      setError("No connection. Try again.");
    }
    setBusy(false);
  };

  if (checking) return <main className="min-h-screen bg-paper" aria-busy="true" />;

  return (
    <main className="min-h-screen bg-paper flex items-center justify-center p-4">
      <form onSubmit={open} className="w-full max-w-sm bg-white border border-ink/10 rounded-[16px] p-8 space-y-5 text-ink">
        <h1 className="font-display font-bold text-2xl">GlowVai admin</h1>
        <div className="space-y-2">
          <label htmlFor="passcode" className="block text-sm font-medium">
            Passcode
          </label>
          <input
            id="passcode"
            type="password"
            required
            autoComplete="current-password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "passcode-error" : undefined}
            className="w-full min-h-12 px-4 rounded-[10px] border border-ink/20 text-base focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          />
          {error && (
            <p id="passcode-error" role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </div>
        <button type="submit" disabled={busy} className="w-full min-h-12 rounded-[10px] bg-brand hover:bg-brand-dark text-white font-semibold disabled:opacity-60">
          {busy ? "Opening" : "Open the admin console"}
        </button>
      </form>
    </main>
  );
}
