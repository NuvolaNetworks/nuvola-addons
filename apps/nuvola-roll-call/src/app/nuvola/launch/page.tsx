import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert, ExternalLink, ArrowRight, ShieldCheck } from "lucide-react";

interface LaunchPageProps {
  searchParams: Promise<{ token?: string; launch_token?: string }>;
}

export default async function NuvolaLaunchPage({ searchParams }: LaunchPageProps) {
  const params = await searchParams;
  const token = params.token ?? params.launch_token;

  if (token && token.trim()) {
    redirect(`/api/nuvola/launch?token=${encodeURIComponent(token.trim())}`);
  }

  return (
    <main className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="max-w-lg w-full rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              Nuvola Academy Add-on SSO
            </p>
            <h1 className="text-xl font-bold text-white">
              Roll-Call Briefing &amp; Shift Training Generator
            </h1>
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 mb-6 flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-100/90 space-y-1">
            <p className="font-semibold text-amber-200">No Nuvola launch token detected</p>
            <p className="text-amber-200/80">
              This endpoint exchanges a signed HS256{" "}
              <code className="rounded bg-slate-950/60 px-1.5 py-0.5 text-xs">
                nuvola:plugin:launch
              </code>{" "}
              token from Nuvola Academy for an <code className="text-xs">httpOnly</code>{" "}
              supervisor session cookie.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <a
            href="https://classen.nuvolaacademy.com/addons"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition"
          >
            Open Nuvola Add-ons
            <ExternalLink className="h-4 w-4" />
          </a>
          <Link
            href="/"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800 transition"
          >
            Preview Demo Mode
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </main>
  );
}
