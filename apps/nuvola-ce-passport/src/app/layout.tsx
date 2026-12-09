import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Multi-State Lateral & Out-of-State CE Passport | Nuvola Academy Add-on",
  description:
    "Map completed Classen-Buck / Nuvola Academy & TCOLE courses against 10 target state POST reciprocity rules and assemble officer-approved POST filing packets.",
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
