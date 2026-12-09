import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Roll-Call Briefing & Shift Training Generator | Nuvola Academy Add-on",
  description:
    "Fast 5-minute law enforcement roll-call briefings on legislative updates, TCOLE mandated topics, and policy refreshers — with 3-question shift sign-off quizzes, supervisor approvals, and printable attendance rosters.",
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
