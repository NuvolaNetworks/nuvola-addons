"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";

interface Props {
  token: string | null;
  nextPath: string;
}

export default function NuvolaLaunchClient({ token, nextPath }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "verifying" | "success" | "error">(
    token ? "verifying" : "idle"
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [academyName, setAcademyName] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function exchangeToken() {
      setStatus("verifying");
      setErrorMsg(null);
      try {
        const res = await fetch("/api/nuvola/launch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, next: nextPath }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          redirectTo?: string;
          session?: { academyName?: string };
        };

        if (cancelled) return;

        if (!res.ok || !data.ok) {
          setStatus("error");
          setErrorMsg(data.error ?? "Unable to verify Nuvola HS256 launch token.");
          return;
        }

        setAcademyName(data.session?.academyName ?? "Nuvola Academy");
        setStatus("success");
        setTimeout(() => {
          router.replace(data.redirectTo ?? "/?nuvola_launched=1");
        }, 450);
      } catch {
        if (!cancelled) {
          setStatus("error");
          setErrorMsg("Network error while exchanging Nuvola launch token.");
        }
      }
    }

    exchangeToken();
    return () => {
      cancelled = true;
    };
  }, [token, nextPath, router]);

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              Nuvola Academy Add-on SSO
            </p>
            <h1 className="text-lg font-semibold text-white">
              Instructor Course Studio &amp; Demand Radar
            </h1>
          </div>
        </div>

        {status === "verifying" && (
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-5 flex items-center gap-4">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-400 shrink-0" />
            <div>
              <p className="text-sm font-medium text-white">
                Verifying signed HS256 Nuvola launch token...
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Exchanging launch claims for an HttpOnly academy session cookie.
              </p>
            </div>
          </div>
        )}

        {status === "success" && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 flex items-center gap-4">
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
            <div>
              <p className="text-sm font-medium text-white">
                Connected to {academyName}
              </p>
              <p className="text-xs text-emerald-300/80 mt-0.5">
                Session cookie established. Opening Instructor Course Studio...
              </p>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-rose-200">
                  Nuvola SSO Verification Failed
                </p>
                <p className="text-xs text-rose-300/90 mt-1">{errorMsg}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="https://classen.nuvolaacademy.com/addons"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 transition"
              >
                Relaunch from Nuvola Academy
                <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700 transition"
              >
                Open Preview Mode
              </Link>
            </div>
          </div>
        )}

        {status === "idle" && (
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-300 space-y-2">
              <p>
                This endpoint exchanges signed <code className="text-indigo-300">nuvola:plugin:launch</code>{" "}
                HS256 tokens issued by Nuvola Academy <code className="text-indigo-300">/addons</code>{" "}
                into a secure <code className="text-indigo-300">HttpOnly</code> instructor session cookie.
              </p>
              <p className="text-xs text-slate-400">
                No launch token was detected in the URL. You can explore the full studio in Preview /
                Demo Instructor Mode or launch directly from your Nuvola Academy Add-ons catalog.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 transition"
              >
                Enter Preview Instructor Mode
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="https://classen.nuvolaacademy.com/addons"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700 transition"
              >
                Nuvola Academy /addons
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
