import { NextResponse } from "next/server";
import { serviceSupabase, hasSupabaseServer } from "../../../lib/supabase-server";

const DEMO_PROS = [
  { id: "demo-1", name: "Carlos Méndez", category: "plumbing", rating: 4.9, reviews: 132, rate_usd_hr: 35, city: "San Salvador, SV" },
  { id: "demo-2", name: "Luis Torres", category: "electrical", rating: 4.8, reviews: 104, rate_usd_hr: 38, city: "San Salvador, SV" },
  { id: "demo-3", name: "Elena Cruz", category: "cleaning", rating: 4.8, reviews: 118, rate_usd_hr: 22, city: "San Salvador, SV" },
];

// GET /api/pros?category= — Supabase Database read (public directory).
export async function GET(req: Request) {
  const cat = new URL(req.url).searchParams.get("category") ?? undefined;
  if (!hasSupabaseServer()) return NextResponse.json({ pros: DEMO_PROS });
  const db = serviceSupabase();
  let q = db!.from("pros").select("*").order("rating", { ascending: false }).limit(50);
  if (cat) q = q.eq("category", cat);
  const { data } = await q;
  return NextResponse.json({ pros: data ?? [] });
}
