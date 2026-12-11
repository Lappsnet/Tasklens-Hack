import { NextResponse } from "next/server";
import { z } from "zod";
import {
  serviceSupabase,
  sessionSupabase,
  hasSupabaseServer,
} from "../../../lib/supabase-server";
import { aiVerify } from "../../../lib/verify";

const NEXT: Record<string, string> = {
  booked: "en_route",
  en_route: "in_progress",
  in_progress: "pending_verify",
};

// Full job state machine: booked → en_route → in_progress → pending_verify → completed.
// Illegal jumps return 409. Only a pass verdict (or explicit approve) completes + captures escrow.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const Action = z.object({
    action: z.enum(["book", "advance", "note", "verify", "rate"]),
    repair_id: z.string().optional(),
    pro_id: z.string().optional(),
    job_id: z.string().optional(),
    slot: z.string().max(100).optional(),
    note: z.string().max(1000).optional(),
    after: z.string().max(2000).optional(),
    stars: z.number().min(1).max(5).optional(),
    comment: z.string().max(500).optional(),
    confirm: z.boolean().optional(),
  });
  const parsed = Action.safeParse(body);
  if (!parsed.success)
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  const a = parsed.data;

  if (!hasSupabaseServer()) {
    // Demo mode: echo the transition so the UI flow works without keys.
    if (a.action === "verify")
      return NextResponse.json({
        demo: true,
        verdict: { verdict: "pass", summary: "Demo pass.", checks: [] },
      });
    return NextResponse.json({
      demo: true,
      job: { id: `demo-job-${Date.now()}`, status: a.action === "book" ? "booked" : "in_progress", escrow_status: "held" },
    });
  }

  const db = serviceSupabase();
  if (!db) return NextResponse.json({ error: "no_supabase" }, { status: 500 });
  let userId: string | null = null;
  try {
    const sb = await sessionSupabase();
    userId = (await sb.auth.getUser()).data.user?.id ?? null;
  } catch {
    userId = null;
  }

  if (a.action === "book") {
    // Triple-gated booking: explicit confirm + real repair + real pro.
    if (a.confirm !== true || !a.repair_id || !a.pro_id)
      return NextResponse.json({ error: "confirm_required" }, { status: 400 });
    const { data: repair } = await db.from("repairs").select("*").eq("id", a.repair_id).single();
    if (!repair) return NextResponse.json({ error: "repair_not_found" }, { status: 404 });
    const { data: pro } = await db.from("pros").select("*").eq("id", a.pro_id).single();
    if (!pro) return NextResponse.json({ error: "pro_not_found" }, { status: 404 });
    const price = (repair as { price_max_usd: number }).price_max_usd ?? 50;
    const { data: job, error } = await db
      .from("jobs")
      .insert({ repair_id: a.repair_id, customer_id: userId, pro_id: a.pro_id, status: "booked", price_usd: price, slot: a.slot ?? "ASAP", escrow_status: "held" })
      .select().single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await db.from("job_events").insert({ job_id: (job as { id: string }).id, kind: "booked", payload: { pro: (pro as { name: string }).name, price_usd: price, slot: a.slot ?? "ASAP" } });
    return NextResponse.json({ job });
  }

  if (!a.job_id) return NextResponse.json({ error: "job_required" }, { status: 400 });
  const { data: job } = await db.from("jobs").select("*, repairs(*)").eq("id", a.job_id).single();
  if (!job) return NextResponse.json({ error: "job_not_found" }, { status: 404 });
  const j = job as { id: string; status: string; repair_id: string; repairs: { title: string; description: string; quote_json: { steps: string[] } } };

  if (a.action === "note") {
    await db.from("job_events").insert({ job_id: j.id, kind: "note", payload: { text: a.note ?? "" } });
    return NextResponse.json({ ok: true });
  }

  if (a.action === "advance") {
    const next = NEXT[j.status];
    if (!next) return NextResponse.json({ error: "illegal_transition" }, { status: 409 });
    await db.from("jobs").update({ status: next }).eq("id", j.id);
    await db.from("job_events").insert({ job_id: j.id, kind: next, payload: {} });
    return NextResponse.json({ job: { ...j, status: next } });
  }

  if (a.action === "verify") {
    if (j.status !== "pending_verify")
      return NextResponse.json({ error: "not_ready" }, { status: 409 });
    const steps: string[] = j.repairs?.quote_json?.steps ?? ["Repair completed"];
    const verdict = await aiVerify({ title: j.repairs?.title ?? "repair", steps, before: j.repairs?.description ?? "", after: a.after ?? "" });
    await db.from("jobs").update({ verify_json: verdict }).eq("id", j.id);
    await db.from("job_events").insert({ job_id: j.id, kind: `verify_${verdict.verdict}`, payload: verdict });
    if (verdict.verdict === "pass") {
      // pass captures the mock escrow and completes the job.
      await db.from("jobs").update({ status: "completed", escrow_status: "captured" }).eq("id", j.id);
      await db.from("job_events").insert({ job_id: j.id, kind: "completed", payload: { escrow: "captured" } });
      return NextResponse.json({ verdict, job: { ...j, status: "completed" } });
    }
    return NextResponse.json({ verdict, job: j });
  }

  // rate
  const { data: rating, error } = await db
    .from("ratings")
    .insert({ job_id: j.id, stars: a.stars ?? 5, comment: a.comment ?? "" })
    .select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db.from("job_events").insert({ job_id: j.id, kind: "rated", payload: { stars: a.stars ?? 5 } });
  return NextResponse.json({ rating });
}
