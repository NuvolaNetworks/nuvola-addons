import Link from "next/link";
import { Shield, ExternalLink, ArrowRight, KeyRound } from "lucide-react";
import { NuvolaLaunchHandoff } from "@/components/NuvolaLaunchHandoff";

interface LaunchPageProps {
  searchParams: Promise<{ token?: string; returnTo?: string }>;
}

export default async function NuvolaLaunchPage({ searchParams }: LaunchPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token.trim() : "";
  const returnTo = typeof params.returnTo === "string" ? params.returnTo : "/";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-12">
      {token ? (
        <NuvolaLaunchHandoff token={token} returnTo={returnTo} />
      ) : (
        <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <span className="inline-flex items-center rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300 ring-1 ring-indigo-500/25">
                Nuvola Academy Add-on · $49/mo per agency
              </span>
              <h1 className="mt-1 text-xl font-semibold text-white">
                Chief &amp; Training Coordinator Audit Pack
              </h1>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            This endpoint accepts signed HS256 SSO launch tokens from Nuvola Academy (
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-indigo-300">
              nuvola:plugin:launch
            </code>
            ) and issues an <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-indigo-300">httpOnly</code>{" "}
            session scoped to your department.
          </p>

          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-400">
            <div className="flex items-center gap-2 font-medium text-slate-200">
              <KeyRound className="h-4 w-4 text-sky-400" />
              <span>No SSO launch token detected in URL</span>
            </div>
            <p className="mt-1.5 leading-relaxed">
              You can launch directly from your Nuvola Academy Add-ons console or explore the interactive Preview / Demo Agency Mode pre-seeded with realistic Texas TCOLE rosters.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              Launch Preview / Demo Agency Mode
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
            >
              Nuvola Academy Add-ons
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      )}
    </main>
  );
}
