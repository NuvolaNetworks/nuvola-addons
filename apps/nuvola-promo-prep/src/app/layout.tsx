import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Promotional Exam & Sergeant/Detective Prep Coach | Nuvola Academy Add-on",
  description:
    "AI-operated Texas law enforcement promotional exam coach for Sergeant, Lieutenant, Detective, and TCOLE Proficiency tracks — plugged directly into Nuvola Academy via signed HS256 SSO and scoped MCP tools.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
        {children}
      </body>
    </html>
  );
}
