import { createBrowserClient } from "@supabase/ssr";

// 1) Supabase Auth + Database + Storage + Realtime (browser side).
// Detector note: real calls to auth.*, from("repairs"), storage.from(),
// and channel().subscribe() live in app/page.tsx and app/api/*.
export function browserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string;
  return createBrowserClient(url, anon);
}

export function hasSupabaseBrowser(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}
