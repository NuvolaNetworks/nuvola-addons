"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, AlertTriangle, Loader2, ExternalLink, ArrowRight } from "lucide-react";

interface Props {
  token: string;
  returnTo: string;
}

export function NuvolaLaunchHandoff({ token, returnTo }: Props) {
  const [status, setStatus] = useState<"verifying" | "error">("verifying");
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    let active = true;

    async function exchange() {
      try {
        const res = await fetch("/api/nuvola/launch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, returnTo }),
        });

        const data = (await res.json()) as {
          ok?: boolean;
          redirectTo?: string;
          error?: string;
        };

        if (!active) return;

        if (res.ok && data.ok) {
          window.location.replace(data.redirectTo || "/");
          return;
        }

        setStatus("error");
        setErrorMessage(data.error || "Unable to verify Nuvola launch token.");
      } catch {
        if (!active) return;
        setStatus("error");
        setErrorMessage("Network error while verifying Nuvola Academy SSO token.");
      }
    }

    void exchange();
    return () => {
      active = false;
    };
  }, [token, returnTo]);

  return (
    <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
          {status === "verifying" ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-amber-400" />
          )}
        </div>
        <div>
          <h1 className="text-lg font-semibold text-white">
            {status === "verifying"
              ? "Verifying Nuvola Academy SSO…"
              : "Nuvola SSO Verification Failed"}
          </h1>
          <p className="text-sm text-slate-400">
            Chief &amp; Training Coordinator Audit Pack
          </p>
        </div>
      </div>

      {status === "verifying" ? (
        <div className="mt-6 space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm text-slate-300">
          <div className="flex items-center gap-2 text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
            <span>Validating HS256 launch signature (`nuvola:plugin:launch`)</span>
          </div>
          <p className="text-xs text-slate-400">
            Establishing your verified `httpOnly` agency session cookie and loading TCOLE inspection compliance records…
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            {errorMessage}
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Launch links expire quickly for security. Re-launch the add-on from your Nuvola Academy Add-ons console, or explore the interactive Preview / Demo Agency Mode below.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              Open Demo Agency Mode
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="https://classen.nuvolaacademy.com/addons"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
            >
              Return to Nuvola Add-ons
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
