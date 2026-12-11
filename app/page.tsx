"use client";
import { useEffect, useState } from "react";
import { browserSupabase, hasSupabaseBrowser } from "../lib/supabase-client";

type Repair = {
  id: string; title: string; description: string; category: string;
  photo_url: string | null; price_min_usd: number | null; price_max_usd: number | null;
  status: string; created_at: string;
};
type Pro = { id: string; name: string; category: string; rating: number; reviews: number; rate_usd_hr: number; city: string; reason?: string };
type Job = { id: string; status: string; price_usd: number; slot: string; escrow_status: string };
type Evt = { id: string; kind: string; payload: unknown; created_at: string };

const CATEGORIES = ["plumbing", "electrical", "appliance", "assembly", "cleaning"];
const ADVANCE_LABEL: Record<string, string> = {
  booked: "Pro en camino",
  en_route: "Empezar trabajo",
  in_progress: "Pedir verificación",
};

export default function Page() {
  const [email, setEmail] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [desc, setDesc] = useState("");
  const [cat, setCat] = useState("plumbing");
  const [file, setFile] = useState<File | null>(null);
  const [quote, setQuote] = useState("");
  const [repairId, setRepairId] = useState<string | null>(null);
  const [pros, setPros] = useState<Pro[]>([]);
  const [proId, setProId] = useState<string | null>(null);
  const [slot, setSlot] = useState("Hoy 4pm");
  const [confirm, setConfirm] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [events, setEvents] = useState<Evt[]>([]);
  const [feed, setFeed] = useState<Repair[]>([]);
  const [note, setNote] = useState("");
  const [after, setAfter] = useState("");
  const [verdict, setVerdict] = useState("");
  const [stars, setStars] = useState(5);
  const [live, setLive] = useState("polling");
  const [msg, setMsg] = useState("");
  const configured = hasSupabaseBrowser();

  useEffect(() => {
    if (!configured) return;
    const sb = browserSupabase();
    sb.auth.getUser().then(({ data }) => setUser(data.user?.email ?? null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setUser(s?.user?.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, [configured]);

  async function loadFeed() {
    if (!configured) return;
    const sb = browserSupabase();
    const { data } = await sb.from("repairs").select("*").order("created_at", { ascending: false }).limit(20);
    if (data) setFeed(data as Repair[]);
  }
  async function loadEvents(jobId: string) {
    if (!configured) return;
    const sb = browserSupabase();
    const { data } = await sb.from("job_events").select("*").eq("job_id", jobId).order("created_at", { ascending: true });
    if (data) setEvents(data as Evt[]);
  }
  useEffect(() => {
    loadFeed();
    if (!configured) return;
    const sb = browserSupabase();
    const ch = sb.channel("repairs-feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "repairs" }, (p) => setFeed((f) => [p.new as Repair, ...f].slice(0, 20)))
      .subscribe((s) => setLive(s));
    const t = setInterval(() => { loadFeed(); if (job) loadEvents(job.id); }, 5000);
    return () => { sb.removeChannel(ch); clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured, job?.id]);

  async function login() {
    const sb = browserSupabase();
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.href } });
    setMsg(error ? `Auth error: ${error.message}` : "Revisa tu correo: magic link enviado.");
  }

  async function submitQuote() {
    setMsg("Cotizando con AI…"); setQuote("");
    try {
      let photo_url: string | null = null;
      if (file && configured) {
        const sb = browserSupabase();
        const name = `${Date.now()}-${file.name.replace(/[^a-z0-9.]+/gi, "-")}`;
        const { error } = await sb.storage.from("repairs").upload(name, file, { contentType: file.type, upsert: false });
        if (error) throw new Error(`Storage: ${error.message}`);
        photo_url = name;
      }
      const res = await fetch("/api/repairs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description: desc, category: cat, photo_url }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "request failed");
      setQuote(JSON.stringify(json.quote, null, 2));
      setRepairId(json.repair?.id ?? null);
      setMsg(`Cotizado: ${json.repair?.id ?? "demo"} — ahora elige pro abajo.`);
      loadFeed();
    } catch (e) { setMsg(`Error: ${e instanceof Error ? e.message : String(e)}`); }
  }

  async function findPros() {
    const res = await fetch("/api/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category: cat }) });
    const json = await res.json();
    setPros(json.pros ?? []);
    if (json.pros?.[0]) setProId(json.pros[0].id);
  }

  async function book() {
    if (!repairId || !proId || !confirm) { setMsg("Marca la confirmación explícita para reservar."); return; }
    const res = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "book", repair_id: repairId, pro_id: proId, slot, confirm: true }) });
    const json = await res.json();
    if (!res.ok) { setMsg(`Error: ${json.error}`); return; }
    setJob(json.job);
    setMsg(`Reservado + pago retenido (escrow ${json.job.escrow_status}).`);
    loadEvents(json.job.id);
  }

  async function act(action: string, extra: object = {}) {
    if (!job) return;
    const res = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, job_id: job.id, ...extra }) });
    const json = await res.json();
    if (!res.ok) { setMsg(`Error: ${json.error}`); return; }
    if (json.job) setJob(json.job);
    if (json.verdict) setVerdict(JSON.stringify(json.verdict, null, 2));
    if (json.rating) setMsg(`Gracias — ${stars}★ registradas. Loop completo.`);
    loadEvents(job.id);
  }

  return (
    <main>
      <div className="hero">
        <h1>TaskLens Hack — Mira, cotiza y reserva un pro</h1>
        <p>Foto + descripción → cotización AI → top-3 pros → reserva con escrow → job en vivo → verificación AI → rating.</p>
        <div className="badges"><span>Database</span><span>Auth</span><span>Storage</span><span>Realtime</span><span>OpenAI</span></div>
      </div>

      <div className="card">
        <h2>1 · Entra (Auth magic link)</h2>
        <div className="row">
          <input placeholder="tu@correo.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="ghost" onClick={login}>Enviar link</button>
        </div>
        <small className="muted">Sesión: {user ?? "invitado (demo OK)"}</small>
      </div>

      <div className="card">
        <h2>2 · Cotiza (AI + Database + Storage)</h2>
        <select value={cat} onChange={(e) => setCat(e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        <div style={{ height: 8 }} />
        <textarea rows={3} placeholder="Ej: fuga bajo el lavamanos…" value={desc} onChange={(e) => setDesc(e.target.value)} />
        <div style={{ height: 8 }} />
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <div style={{ height: 12 }} />
        <div className="row">
          <button className="primary" onClick={submitQuote} disabled={!desc.trim()}>Cotizar con AI</button>
          <button className="ghost" onClick={findPros}>Buscar top-3 pros</button>
        </div>
        {msg && <p><small className="muted">{msg}</small></p>}
        {quote && <pre>{quote}</pre>}
      </div>

      {pros.length > 0 && (
        <div className="card">
          <h2>3 · Elige pro y reserva (escrow hold)</h2>
          {pros.map((p) => (
            <label key={p.id} style={{ display: "block", padding: "6px 0" }}>
              <input type="radio" name="pro" checked={proId === p.id} onChange={() => setProId(p.id)} />{" "}
              <strong>{p.name}</strong> · {p.reason}
            </label>
          ))}
          <div style={{ height: 8 }} />
          <input value={slot} onChange={(e) => setSlot(e.target.value)} placeholder="Slot: Hoy 4pm" />
          <label style={{ display: "block", margin: "8px 0" }}>
            <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> Confirmo explícitamente reservar a este pro (sin esto no se reserva).
          </label>
          <button className="primary" onClick={book}>Reservar + retener pago</button>
        </div>
      )}

      {job && (
        <div className="card">
          <h2>4 · Job en vivo — {job.status} · escrow {job.escrow_status}</h2>
          {ADVANCE_LABEL[job.status] && <button className="primary" onClick={() => act("advance")}>{ADVANCE_LABEL[job.status]}</button>}
          <div style={{ height: 8 }} />
          <div className="row">
            <input placeholder="Nota del job…" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="ghost" onClick={() => { act("note", { note }); setNote(""); }}>Añadir nota</button>
          </div>
          <div style={{ height: 8 }} />
          <textarea rows={2} placeholder="Describe el ANTES y el DESPUÉS para verificar…" value={after} onChange={(e) => setAfter(e.target.value)} />
          <div style={{ height: 8 }} />
          <div className="row">
            <button className="ghost" onClick={() => act("verify", { after })} disabled={job.status !== "pending_verify"}>Verificar con AI</button>
            <select value={stars} onChange={(e) => setStars(Number(e.target.value))}>{[5,4,3,2,1].map((s) => <option key={s} value={s}>{s}★</option>)}</select>
            <button className="ghost" onClick={() => act("rate", { stars, comment: "Buen trabajo" })} disabled={job.status !== "completed"}>Calificar</button>
          </div>
          {verdict && <pre>{verdict}</pre>}
          <h3>Timeline</h3>
          <ul className="feed">{events.map((e) => <li key={e.id}><strong>{e.kind}</strong> · <small className="muted">{new Date(e.created_at).toLocaleString()}</small></li>)}</ul>
        </div>
      )}

      <div className="card">
        <h2>Feed en vivo (Realtime) <span className="live">● {live}</span></h2>
        <ul className="feed">
          {feed.map((r) => <li key={r.id}><strong>{r.title}</strong> · {r.category}<br /><small className="muted">${r.price_min_usd ?? "?"}–${r.price_max_usd ?? "?"}</small></li>)}
          {feed.length === 0 && <li><small className="muted">Sin reportes aún.</small></li>}
        </ul>
      </div>
    </main>
  );
}
