import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Instructor Course Studio & Demand Radar | Nuvola Academy Add-on",
  description:
    "AI-assisted TCOLE/POST course authoring workspace, live learner demand radar, exam bank generator, and human-approved submission queue for Nuvola Instructor Revenue Pool SMEs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
