import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chief & Training Coordinator Audit Pack | Nuvola Academy Add-on",
  description:
    "1-click TCOLE & State POST inspection readiness binders, officer cycle compliance tracking, and human-approved compliance nudges for law enforcement agencies on Nuvola Academy.",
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
