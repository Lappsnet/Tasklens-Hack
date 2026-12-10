import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Supabase Auth callback: exchanges the magic-link ?code for a cookie session.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") ?? "/";
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supaUrl || !anon)
    return NextResponse.redirect(new URL("/?auth=no_supabase", url));
  if (!code) return NextResponse.redirect(new URL("/", url));
  const store = await cookies();
  const sb = createServerClient(supaUrl, anon, {
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(toSet) {
        toSet.forEach(({ name, value, options }) =>
          store.set(name, value, options),
        );
      },
    },
  });
  await sb.auth.exchangeCodeForSession(code);
  return NextResponse.redirect(new URL(next, url));
}
