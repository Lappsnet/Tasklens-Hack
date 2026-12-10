"use client";
import { useEffect, useState } from "react";
import { browserSupabase, hasSupabaseBrowser } from "../lib/supabase-client";

type Repair = {
  id: string;
  title: string;
  description: string;
  category: string;
  photo_url: string | null;
  price_min_usd: number | null;
  price_max_usd: number | null;
  status: string;
  created_at: string;
};

const CATEGORIES = ["plumbing", "electrical", "appliance", "assembly", "cleaning"];

export default function Page() {
  const [email, setEmail] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [desc, setDesc] = useState("");
  const [cat, setCat] = useState("plumbing");
  const [file, setFile] = useState<File | null>(null);
  const [quote, setQuote] = useState<string>("");
  const [feed, setFeed] = useState<Repair[]>([]);
  const [live, setLive] = useState("polling");
  const [msg, setMsg] = useState("");

  const configured = hasSupabaseBrowser();

  // ---- Supabase Auth: session + magic link ----
  useEffect(() => {
    if (!configured) return;
    const sb = browserSupabase();
    sb.auth.getUser().then(({ data }) => setUser(data.user?.email ?? null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) =>
      setUser(s?.user?.email ?? null),
    );
    return () => sub.subscription.unsubscribe();
  }, [configured]);

  async function login() {
    const sb = browserSupabase();
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.href },
    });
    setMsg(error ? `Auth error: ${error.message}` : "Revisa tu correo: magic link enviado.");
  }

  // ---- Supabase Database: list repairs ----
  async function load() {
    if (!configured) return;
    const sb = browserSupabase();
    const { data } = await sb
      .from("repairs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20);
    if (data) setFeed(data as Repair[]);
  }
  useEffect(() => {
    load();
    if (!configured) return;
    // ---- Supabase Realtime: live inserts ----
    const sb = browserSupabase();
    const ch = sb
      .channel("repairs-feed")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "repairs" },
        (payload) => setFeed((f) => [payload.new as Repair, ...f].slice(0, 20)),
      )
      .subscribe((s) => setLive(s));
    const t = setInterval(load, 5000); // polling fallback
    return () => {
      sb.removeChannel(ch);
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured]);

  // ---- Submit: Storage upload + Database insert + OpenAI quote ----
  async function submit() {
    setMsg("Cotizando con AI…");
    setQuote("");
    try {
      let photo_url: string | null = null;
      if (file && configured) {
        // Supabase Storage: private bucket, upload from browser
        const sb = browserSupabase();
        const name = `${Date.now()}-${file.name.replace(/[^a-z0-9.]+/gi, "-")}`;
        const { error } = await sb.storage.from("repairs").upload(name, file, {
          contentType: file.type,
          upsert: false,
        });
        if (error) throw new Error(`Storage: ${error.message}`);
        photo_url = name;
      }
      const res = await fetch("/api/repairs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: desc, category: cat, photo_url }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "request failed");
      setQuote(JSON.stringify(json.quote, null, 2));
      setMsg(`Guardado: ${json.repair?.id ?? "ok"} · feed en vivo abajo.`);
      setDesc("");
      load();
    } catch (e) {
      setMsg(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <main>
      <div className="hero">
        <h1>TaskLens Hack — Mira, cotiza y reserva un pro</h1>
        <p>
          Sube una foto del daño, describe el problema y recibe una cotización
          AI con precio y pasos. Construido en el Supabase Builder Day.
        </p>
        <div className="badges">
          <span>Database</span>
          <span>Auth</span>
          <span>Storage</span>
          <span>Realtime</span>
          <span>OpenAI</span>
        </div>
      </div>

      <div className="card">
        <h2>1 · Entra con magic link (Auth)</h2>
        {!configured && <p>Opcional sin Supabase: puedes cotizar en modo demo.</p>}
        <div className="row">
          <input
            placeholder="tu@correo.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button className="ghost" onClick={login}>Enviar magic link</button>
          <button
            className="ghost"
            onClick={async () => {
              const sb = browserSupabase();
              await sb.auth.signOut();
              setUser(null);
            }}
          >
            Salir
          </button>
        </div>
        <small className="muted">Sesión: {user ?? "invitado"}</small>
      </div>

      <div className="card">
        <h2>2 · Describe tu reparación (Database + Storage + AI)</h2>
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <div style={{ height: 8 }} />
        <textarea
          rows={3}
          placeholder="Ej: fuga bajo el lavamanos, gotea cada 5 segundos…"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
        />
        <div style={{ height: 8 }} />
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <div style={{ height: 12 }} />
        <button className="primary" onClick={submit} disabled={!desc.trim()}>
          Cotizar con AI y guardar
        </button>
        {msg && <p><small className="muted">{msg}</small></p>}
        {quote && <pre>{quote}</pre>}
      </div>

      <div className="card">
        <h2>3 · Feed en vivo (Realtime) <span className="live">● {live}</span></h2>
        <ul className="feed">
          {feed.map((r) => (
            <li key={r.id}>
              <strong>{r.title}</strong> · {r.category} · {r.status}
              <br />
              <small className="muted">
                {r.description.slice(0, 120)} · ${r.price_min_usd ?? "?"}–${r.price_max_usd ?? "?"} ·
                {" "}{new Date(r.created_at).toLocaleString()}
              </small>
            </li>
          ))}
          {feed.length === 0 && <li><small className="muted">Sin reportes aún — sé el primero.</small></li>}
        </ul>
      </div>

      <div className="card">
        <h2>Cómo funciona</h2>
        <small className="muted">
          Foto → Storage(bucket repairs) · AI(OpenAI gpt-4o-mini) → quote JSON ·
          insert en Database(tabla repairs, RLS por usuario) · Realtime emite el
          INSERT y el feed se actualiza sin refresh. Auth con magic link.
        </small>
      </div>
    </main>
  );
}
