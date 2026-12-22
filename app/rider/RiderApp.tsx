"use client";
import "./rider.css";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { JobCard } from "./JobCard";
import { riderAuth } from "@/lib/rider-web/firebase";
import { signOutRider } from "@/lib/rider-web/session";
import { api, ApiError, money, type Earnings, type HistoryRow, type Job, type Profile } from "./riderApi";

// The delivery partner portal. Talks only to /api/rider/* on this site. Jobs are polled every 15 s (backing off when the
// network fails, paused while the page is hidden). Orders and personal data are never cached by the service worker.

type Tab = "jobs" | "earnings" | "history" | "me";
type Toast = { tone: "ok" | "error" | "info"; text: string } | null;

const ICON: Record<Tab, ReactNode> = {
  jobs: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7l9-4 9 4-9 4-9-4z" /><path d="M3 7v10l9 4 9-4V7" /><path d="M12 11v10" /></svg>,
  earnings: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18" /><circle cx="16.5" cy="14.5" r="1.2" /></svg>,
  history: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  me: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></svg>,
};
const LABEL: Record<Tab, string> = { jobs: "Jobs", earnings: "Earnings", history: "History", me: "Profile" };

function beep() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Sound is a nice-to-have. A phone that blocks audio still shows the banner.
  }
}

function Logo() {
  return (
    <span className="rd-logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" width={26} height={26} />
    </span>
  );
}

function SignIn({ onDone }: { onDone: (p: Profile) => void }) {
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/rider/signin", { phone, pin });
      const me = await api<{ partner: Profile }>("/api/rider/me");
      setPin("");
      onDone(me.partner);
    } catch (err) {
      setPin("");
      const e2 = err as ApiError;
      setError(e2.code === "LOCKED" || e2.code === "RATE_LIMITED" ? `${e2.message}${e2.retryAfter ? ` Try again in about ${Math.ceil(e2.retryAfter / 60)} min.` : ""}` : e2.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rd-authwrap">
    <aside className="rd-brand">
      <span aria-hidden="true" className="rd-ring r1" /><span aria-hidden="true" className="rd-ring r2" /><span aria-hidden="true" className="rd-ring r3" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="rd-wm" src="/brand/glowvai-wordmark-white.png" alt="GlowVai" width={132} height={35} />
      <span className="rd-tag">Delivery partner</span>
      <ul className="rd-points">
        <li><b>New deliveries, with a sound</b><span>They appear in your list the moment they are given to you.</span></li>
        <li><b>Made for one hand</b><span>Large buttons you can press on the move.</span></li>
        <li><b>Your earnings, job by job</b><span>Each delivered job adds your rate.</span></li>
      </ul>
    </aside>
    <main className="rd-auth">
      <h1>Sign in</h1>
      <p className="lead">Use your mobile number and PIN.</p>
      <form onSubmit={submit} noValidate>
        <label className="rd-field"><span>Mobile number</span>
          <input className="rd-input" inputMode="tel" autoComplete="username" maxLength={14} placeholder="10-digit number" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="rd-field"><span>6-digit PIN</span>
          <input className="rd-input" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} placeholder="••••••" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        </label>
        {error ? <div className="rd-note error" role="alert">{error}</div> : null}
        <button className="rd-btn" style={{ width: "100%" }} disabled={busy || phone.replace(/\D/g, "").length < 10 || pin.length !== 6}>{busy ? "Signing in..." : "Sign in"}</button>
      </form>
      <p className="rd-sub" style={{ textAlign: "center", marginTop: 18 }}>Forgot your PIN? Ask the GlowVai team to reset it. After 5 wrong tries sign-in locks for 15 minutes.</p>
    </main>
    </div>
  );
}
function Logo2() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/icon-192.png" alt="GlowVai" width={48} height={48} style={{ borderRadius: "50%" }} />;
}

export function RiderApp() {
  const [phase, setPhase] = useState<"loading" | "out" | "in">("loading");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tab, setTab] = useState<Tab>("jobs");
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [offlineNet, setOfflineNet] = useState(false);
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const known = useRef<Set<string> | null>(null);
  const fails = useRef(0);
  const timer = useRef<number | null>(null);

  const say = useCallback((tone: "ok" | "error" | "info", text: string) => {
    setToast({ tone, text });
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 6000);
  }, []);

  // Not signed in or not approved: a rider account goes to its status page, anyone else to sign-in (or the PIN form for existing partners).
  const leave = useCallback(() => {
    if (riderAuth().currentUser) window.location.replace("/rider/status");
    else if (new URLSearchParams(window.location.search).has("pin")) setPhase("out");
    else window.location.replace("/rider/sign-in");
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const data = await api<{ deliveries: Job[] }>("/api/rider/deliveries");
      fails.current = 0;
      setOfflineNet(false);
      const ids = new Set(data.deliveries.map((j) => j.orderId));
      if (known.current && data.deliveries.some((j) => !known.current!.has(j.orderId) && !j.accepted)) {
        beep();
        say("info", "New delivery assigned to you.");
      }
      known.current = ids;
      setJobs(data.deliveries);
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 401) {
        leave();
        return;
      }
      fails.current += 1;
      setOfflineNet(e.code === "NETWORK");
    }
  }, [say, leave]);

  // Session check once.
  useEffect(() => {
    void riderAuth()
      .authStateReady()
      .then(() => api<{ partner: Profile }>("/api/rider/me"))
      .then((me) => {
        setProfile(me.partner);
        setPhase("in");
      })
      .catch(() => leave());
  }, [leave]);

  // Install shell cache (service worker). Shell only: it never touches /api or orders.
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/rider-sw.js", { scope: "/rider" }).catch(() => undefined);
  }, []);

  // Polling: every 15 s, doubling after failures up to 2 min, stopped while the page is hidden.
  useEffect(() => {
    if (phase !== "in") return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      if (document.visibilityState === "visible") await loadJobs();
      const wait = Math.min(120_000, 15_000 * 2 ** Math.min(fails.current, 3));
      timer.current = window.setTimeout(tick, wait);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        if (timer.current) window.clearTimeout(timer.current);
        void tick();
      }
    };
    void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      if (timer.current) window.clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [phase, loadJobs]);

  useEffect(() => {
    if (phase !== "in") return;
    if (tab === "earnings") api<{ earnings: Earnings }>("/api/rider/earnings").then((d) => setEarnings(d.earnings)).catch(() => undefined);
    if (tab === "history") api<{ history: HistoryRow[] }>("/api/rider/history").then((d) => setHistory(d.history)).catch(() => undefined);
  }, [tab, phase, jobs]);

  // Share the live location every 30 s while any job is out for delivery.
  const outCount = (jobs ?? []).filter((j) => j.pickedUp).length;
  useEffect(() => {
    if (outCount === 0 || !("geolocation" in navigator)) return;
    const send = () =>
      navigator.geolocation.getCurrentPosition(
        (pos) => void api("/api/rider/location", { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null }).catch(() => undefined),
        () => undefined,
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
      );
    send();
    const t = window.setInterval(() => document.visibilityState === "visible" && send(), 30_000);
    return () => {
      window.clearInterval(t);
      void api("/api/rider/location/stop", {}).catch(() => undefined);
    };
  }, [outCount]);

  async function toggleOnline() {
    if (!profile) return;
    try {
      const r = await api<{ online: boolean }>("/api/rider/availability", { online: !profile.online });
      setProfile({ ...profile, online: r.online });
      say("ok", r.online ? "You are online. New deliveries can reach you." : "You are offline. Finish any jobs you already have.");
    } catch (err) {
      say("error", (err as Error).message);
    }
  }

  async function signOut() {
    const rider = riderAuth().currentUser !== null;
    await api("/api/rider/logout", {}).catch(() => undefined);
    await signOutRider().catch(() => undefined);
    if (rider) return void window.location.replace("/rider/sign-in");
    setProfile(null);
    setJobs(null);
    known.current = null;
    setPhase("out");
  }

  if (phase === "loading") return <div className="rd"><div className="rd-wrap" style={{ paddingTop: 80 }}><div className="rd-sk" /><div className="rd-sk" /></div></div>;
  if (phase === "out") return <div className="rd"><SignIn onDone={(p) => { setProfile(p); setJobs(null); known.current = null; setTab("jobs"); setPhase("in"); }} /></div>;

  const newCount = (jobs ?? []).filter((j) => !j.accepted).length;
  return (
    <div className="rd">
      <header className="rd-top">
        <div className="rd-top-in">
          <Logo />
          <div className="rd-hi"><b>Hi, {profile?.firstName || "partner"}</b><span>{profile?.online ? "Online" : "Offline"}{offlineNet ? " · no network" : ""}</span></div>
          <button className={`rd-switch${profile?.online ? " on" : ""}`} role="switch" aria-checked={profile?.online === true} onClick={toggleOnline}><i />{profile?.online ? "Online" : "Offline"}</button>
        </div>
      </header>
      <main className="rd-wrap">
        {tab === "jobs" ? (
          <>
            <h1 className="rd-h">Your deliveries</h1>
            {!profile?.online ? <div className="rd-note info">You are offline. Go online to be given new deliveries.</div> : null}
            {jobs === null ? <><div className="rd-sk" /><div className="rd-sk" /></> : jobs.length === 0 ? (
              <div className="rd-empty">{ICON.jobs}<p>No deliveries right now.<br />New ones appear here with a sound.</p></div>
            ) : jobs.map((j) => <JobCard key={j.orderId} job={j} onChange={loadJobs} say={say} />)}
          </>
        ) : null}
        {tab === "earnings" ? <EarningsView e={earnings} /> : null}
        {tab === "history" ? <HistoryView rows={history} /> : null}
        {tab === "me" ? <ProfileView profile={profile} jobs={jobs ?? []} say={say} onSignOut={signOut} /> : null}
      </main>
      {toast ? <div className="rd-toast" role="status"><div className={`rd-note ${toast.tone}`}>{toast.text}</div></div> : null}
      <nav className="rd-nav" aria-label="Sections">
        <div className="rd-nav-in">
          {(Object.keys(LABEL) as Tab[]).map((t) => (
            <button key={t} aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>
              {ICON[t]}
              {LABEL[t]}
              {t === "jobs" && newCount > 0 ? <span className="rd-badge">{newCount}</span> : null}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

function EarningsView({ e }: { e: Earnings | null }) {
  if (!e) return <><h1 className="rd-h">Earnings</h1><div className="rd-sk" /></>;
  const max = Math.max(1, ...e.days.map((d) => d.amount));
  return (
    <>
      <h1 className="rd-h">Earnings</h1>
      <div className="rd-stat">
        <div><small>Today ({e.today.jobs} jobs)</small><b>{money(e.today.amount)}</b></div>
        <div><small>This week ({e.week.jobs} jobs)</small><b>{money(e.week.amount)}</b></div>
        <div><small>To be paid</small><b>{money(e.unsettled)}</b></div>
        <div><small>Paid so far</small><b>{money(e.settled)}</b></div>
      </div>
      <div className="rd-card" style={{ marginTop: 14 }}>
        <b>Cash to deposit</b>
        <p className="rd-sub" style={{ margin: "6px 0" }}>
          {e.cash.balance > 0
            ? `You are holding ${money(e.cash.balance)} of cash on delivery orders (${e.cash.pendingOrders} order${e.cash.pendingOrders === 1 ? "" : "s"}). Hand it to the GlowVai team; they record the deposit here.`
            : "No cash to deposit. Cash you collect shows here until the GlowVai team records your deposit."}
        </p>
        <small style={{ color: "var(--rd-mute)" }}>Collected {money(e.cash.collected)} · Deposited {money(e.cash.deposited)}</small>
      </div>
      <div className="rd-card" style={{ marginTop: 14 }}>
        <b>Last 7 days</b>
        <div className="rd-bars" role="img" aria-label="Earnings for the last 7 days">
          {e.days.map((d) => <div key={d.day} className="rd-bar"><i style={{ height: `${Math.max(3, (d.amount / max) * 100)}%` }} />{d.day.slice(8)}</div>)}
        </div>
      </div>
      <div className="rd-card">
        <b>Recent deliveries</b>
        {e.recent.length === 0 ? <p className="rd-sub">Nothing yet. Each delivered job adds your rate here.</p> : (
          <ul className="rd-list">{e.recent.map((r) => <li key={r.orderId}><span>{r.orderId}<br /><small style={{ color: "var(--rd-mute)" }}>{new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</small></span><span>{money(r.amount)} {r.settled ? <span className="rd-pill ok">Paid</span> : <span className="rd-pill">Due</span>}</span></li>)}</ul>
        )}
      </div>
    </>
  );
}

function HistoryView({ rows }: { rows: HistoryRow[] | null }) {
  return (
    <>
      <h1 className="rd-h">Completed deliveries</h1>
      {rows === null ? <div className="rd-sk" /> : rows.length === 0 ? <div className="rd-empty">{ICON.history}<p>Delivered jobs will be listed here.</p></div> : (
        <div className="rd-card"><ul className="rd-list">{rows.map((r) => <li key={r.orderId}><span>{r.orderId}<br /><small style={{ color: "var(--rd-mute)" }}>{r.area} · {r.itemsCount} items</small></span><span style={{ textAlign: "right" }}>{r.deliveredAt ? new Date(r.deliveredAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}{r.cash ? <><br /><small>Cash {money(r.cash)}</small></> : null}</span></li>)}</ul></div>
      )}
    </>
  );
}

function ProfileView({ profile, jobs, say, onSignOut }: { profile: Profile | null; jobs: Job[]; say: (t: "ok" | "error" | "info", s: string) => void; onSignOut: () => void }) {
  const [type, setType] = useState("");
  const [orderId, setOrderId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/rider/issues", { type, orderId: orderId || undefined, note });
      setNote("");
      setType("");
      say("ok", "Sent to the GlowVai team.");
    } catch (err) {
      say("error", (err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1 className="rd-h">Profile</h1>
      <div className="rd-card">
        <ul className="rd-list">
          <li><span>Name</span><b>{profile?.name}</b></li>
          <li><span>Vehicle</span><b>{profile?.vehicle || "Not set"}</b></li>
          <li><span>Phone</span><b>{profile?.phoneMasked}</b></li>
        </ul>
        <p className="rd-sub">To change your details or reset your PIN, ask the GlowVai team.</p>
      </div>
      <form className="rd-card" onSubmit={send}>
        <b>Report a problem</b>
        <label className="rd-field"><span>About</span>
          <select className="rd-select" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Choose</option><option value="ORDER">An order</option><option value="PAYMENT">Cash or payment</option><option value="SAFETY">Safety</option><option value="APP">This app</option><option value="OTHER">Something else</option>
          </select>
        </label>
        {jobs.length > 0 ? (
          <label className="rd-field"><span>Which order (optional)</span>
            <select className="rd-select" value={orderId} onChange={(e) => setOrderId(e.target.value)}><option value="">None</option>{jobs.map((j) => <option key={j.orderId}>{j.orderId}</option>)}</select>
          </label>
        ) : null}
        <label className="rd-field"><span>What happened</span><textarea className="rd-text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button className="rd-btn" style={{ width: "100%" }} disabled={busy || !type || note.trim().length < 5}>Send to GlowVai</button>
      </form>
      <button className="rd-btn danger" style={{ width: "100%" }} onClick={onSignOut}>Sign out</button>
    </>
  );
}
