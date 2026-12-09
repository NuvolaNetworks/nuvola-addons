"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Shield,
  ShieldCheck,
} from "lucide-react";

interface LaunchSessionInfo {
  user_name: string;
  corporation_name: string;
  membership: string;
  granted_scopes: string[];
}

function NuvolaLaunchInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("nuvola_token") || searchParams.get("token");

  const [status, setStatus] = useState<"verifying" | "verified" | "error" | "missing">(
    token ? "verifying" : "missing"
  );
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [session, setSession] = useState<LaunchSessionInfo | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;

    async function exchangeToken() {
      try {
        const res = await fetch("/api/nuvola/launch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nuvola_token: token }),
        });
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok || !data.ok) {
          setErrorMsg(data.error || "Unable to verify signed Nuvola launch token.");
          setStatus("error");
          return;
        }

        setSession(data.session);
        setStatus("verified");
        setTimeout(() => {
          if (!cancelled) {
            router.replace("/");
          }
        }, 900);
      } catch {
        if (!cancelled) {
          setErrorMsg("Network error while exchanging Nuvola launch token.");
          setStatus("error");
        }
      }
    }

    exchangeToken();
    return () => {
      cancelled = true;
    };
  }, [token, router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl shadow-indigo-950/30">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 ring-1 ring-indigo-500/30">
            <Shield className="h-6 w-6 text-indigo-400" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              Nuvola Academy Signed SSO Handoff
            </p>
            <h1 className="text-lg font-bold text-white">
              Promotional Exam Prep Coach
            </h1>
          </div>
        </div>

        {status === "verifying" && (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <Loader2 className="h-10 w-10 animate-spin text-indigo-400" />
            <div>
              <p className="font-medium text-slate-100">
                Verifying HS256 Nuvola Launch Token...
              </p>
              <p className="mt-1 text-sm text-slate-400">
                Validating officer identity, academy corporation, and granted MCP scopes.
              </p>
            </div>
          </div>
        )}

        {status === "verified" && session && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <p className="font-semibold text-emerald-200">
                  SSO Session Verified — Redirecting to Study Command...
                </p>
                <p className="mt-1 text-sm text-emerald-300/80">
                  Signed in as <span className="font-semibold text-white">{session.user_name}</span> ({session.corporation_name}).
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm">
              <div className="flex items-center justify-between text-slate-400">
                <span>Membership Tier</span>
                <span className="font-medium text-slate-200">{session.membership}</span>
              </div>
              <div className="mt-3">
                <p className="text-xs uppercase tracking-wider text-slate-500">Granted Scopes</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {session.granted_scopes.map((scope) => (
                    <span
                      key={scope}
                      className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-xs text-indigo-300"
                    >
                      {scope}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <Link
              href="/"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
            >
              Enter Study Workspace Now
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-5">
            <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <p className="font-semibold text-rose-200">Nuvola Launch Verification Failed</p>
                <p className="mt-1 text-sm text-rose-300/80">{errorMsg}</p>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <a
                href="https://classen.nuvolaacademy.com/addons"
                target="_blank"
                rel="noreferrer"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
              >
                Relaunch from Nuvola Academy
                <ExternalLink className="h-4 w-4" />
              </a>
              <Link
                href="/"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-700"
              >
                Open Officer Demo Mode
              </Link>
            </div>
          </div>
        )}

        {status === "missing" && (
          <div className="space-y-5">
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold text-amber-200">No Nuvola Launch Token Detected</p>
                <p className="mt-1 text-sm text-amber-200/80">
                  Launch this add-on from your agency&apos;s Nuvola Academy <code className="rounded bg-slate-900 px-1 py-0.5 text-xs">/addons</code> page for verified SSO, or try the full interactive coach immediately in Officer Demo Mode.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Link
                href="/"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
              >
                Try Officer Demo Mode
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="https://classen.nuvolaacademy.com/addons"
                target="_blank"
                rel="noreferrer"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-700"
              >
                Nuvola Academy Add-ons
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function NuvolaLaunchPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
          Loading Nuvola SSO handoff...
        </main>
      }
    >
      <NuvolaLaunchInner />
    </Suspense>
  );
}
