import { NextResponse } from "next/server";
import { z } from "zod";
import { aiQuote } from "../../../lib/quote";
import {
  serviceSupabase,
  sessionSupabase,
  hasSupabaseServer,
  REPAIRS_BUCKET,
} from "../../../lib/supabase-server";

const Body = z.object({
  description: z.string().min(3).max(2000),
  category: z.string().min(2).max(40),
  photo_url: z.string().max(300).nullable().optional(),
});

// POST /api/repairs — Supabase Database insert (+ signed Storage URL) + OpenAI quote.
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success)
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const quote = await aiQuote({
    description: parsed.data.description,
    category: parsed.data.category,
  });

  if (!hasSupabaseServer()) {
    // Demo mode (no key): quote works, nothing persisted.
    return NextResponse.json({
      quote,
      repair: { id: `demo-${Date.now()}`, status: "quoted" },
      demo: true,
    });
  }

  // Supabase Auth: who is calling (cookie session, magic-link login)?
  let userId: string | null = null;
  try {
    const sb = await sessionSupabase();
    const { data } = await sb.auth.getUser();
    userId = data.user?.id ?? null;
  } catch {
    userId = null;
  }

  // Supabase Database: validated insert through the service role.
  const db = serviceSupabase();
  if (!db)
    return NextResponse.json({ error: "no_supabase" }, { status: 500 });
  const { data, error } = await db
    .from("repairs")
    .insert({
      user_id: userId,
      title: quote.title,
      description: parsed.data.description,
      category: parsed.data.category,
      photo_url: parsed.data.photo_url ?? null,
      quote_json: quote,
      price_min_usd: quote.price_min_usd,
      price_max_usd: quote.price_max_usd,
      status: "quoted",
    })
    .select()
    .single();
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });

  // Supabase Storage: short-lived signed URL for the private photo.
  let signed_photo_url: string | null = null;
  if (data?.photo_url) {
    const { data: signed } = await db.storage
      .from(REPAIRS_BUCKET)
      .createSignedUrl(data.photo_url, 3600);
    signed_photo_url = signed?.signedUrl ?? null;
  }
  return NextResponse.json({ quote, repair: data, signed_photo_url });
}

// GET /api/repairs — Supabase Database read (latest 20, RLS enforced for anon).
export async function GET() {
  if (!hasSupabaseServer()) return NextResponse.json({ repairs: [] });
  const db = serviceSupabase();
  const { data } = await db!
    .from("repairs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(20);
  return NextResponse.json({ repairs: data ?? [] });
}
