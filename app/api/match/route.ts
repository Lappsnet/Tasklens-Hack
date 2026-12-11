import { NextResponse } from "next/server";
import { z } from "zod";
import { serviceSupabase, hasSupabaseServer } from "../../../lib/supabase-server";
import { top3 } from "../../../lib/match";

const Body = z.object({ category: z.string().min(2).max(40) });

const DEMO_PROS = [
  { id: "demo-1", name: "Carlos Méndez", category: "plumbing", rating: 4.9, reviews: 132, rate_usd_hr: 35, city: "San Salvador, SV" },
  { id: "demo-2", name: "Luis Torres", category: "electrical", rating: 4.8, reviews: 104, rate_usd_hr: 38, city: "San Salvador, SV" },
  { id: "demo-3", name: "Elena Cruz", category: "cleaning", rating: 4.8, reviews: 118, rate_usd_hr: 22, city: "San Salvador, SV" },
];

// POST /api/match — Supabase Database read (pros) + deterministic top-3.
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success)
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  if (!hasSupabaseServer())
    return NextResponse.json({ pros: top3(DEMO_PROS as never, parsed.data.category), demo: true });
  const db = serviceSupabase();
  const { data } = await db!.from("pros").select("*").limit(50);
  return NextResponse.json({ pros: top3((data ?? []) as never, parsed.data.category) });
}

// GET /api/pros — public pro directory (Database read).
export async function GET(req: Request) {
  const cat = new URL(req.url).searchParams.get("category") ?? undefined;
  if (!hasSupabaseServer()) return NextResponse.json({ pros: DEMO_PROS });
  const db = serviceSupabase();
  let q = db!.from("pros").select("*").order("rating", { ascending: false }).limit(50);
  if (cat) q = q.eq("category", cat);
  const { data } = await q;
  return NextResponse.json({ pros: data ?? [] });
}
