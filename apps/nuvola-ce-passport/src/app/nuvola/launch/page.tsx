import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ExternalLink, ShieldCheck } from "lucide-react";

interface LaunchPageProps {
  searchParams: Promise<{ token?: string; error?: string }>;
}

export default async function NuvolaLaunchPage({ searchParams }: LaunchPageProps) {
  const params = await searchParams;

  if (params.token && params.token.trim().length > 0) {
    redirect(`/api/nuvola/launch?token=${encodeURIComponent(params.token)}`);
  }

  return (
    <main className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="max-w-lg w-full rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl shadow-indigo-950/30">
        <div className="flex items-center gap-3 mb-5">
          <div className="h-11 w-11 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              Nuvola Academy Add-on SSO
            </p>
            <h1 className="text-xl font-semibold text-white">
              Multi-State CE Passport Launch
            </h1>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed mb-6">
          This endpoint exchanges a signed RFC 7519 HS256 Nuvola Academy launch
          token (<code className="text-indigo-300">nuvola:plugin:launch</code>)
          for a secure <code className="text-indigo-300">httpOnly</code> officer
          session cookie (<code className="text-indigo-300">nuvola_addon_session</code>).
        </p>

        {params.error ? (
          <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            Launch notice: {params.error}
          </div>
        ) : null}

        <div className="space-y-3">
          <Link
            href="/"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition"
          >
            Continue in Demo Officer Mode
            <ArrowRight className="h-4 w-4" />
          </Link>

          <a
            href="https://classen.nuvolaacademy.com/addons"
            target="_blank"
            rel="noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition"
          >
            Open Nuvola Academy /addons
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </main>
  );
}
