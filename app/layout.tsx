import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TaskLens Hack — Mira, cotiza y reserva un pro",
  description:
    "Sube una foto del daño, describe el problema y recibe una cotización AI con precio y pasos. Auth + Database + Storage + Realtime con Supabase.",
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? "https://tasklens-hack.vercel.app",
  ),
  openGraph: {
    title: "TaskLens Hack — cotiza tu reparación en segundos",
    description:
      "Foto + descripción → cotización AI → pro asignado → feed en vivo. Built with Supabase.",
    images: ["/icon.svg"],
  },
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
