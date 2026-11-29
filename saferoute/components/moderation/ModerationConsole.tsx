"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, EyeOff, RotateCcw, ShieldAlert, XCircle } from "lucide-react";

interface ModeratableReport {
  id: string;
  category: string;
  severity: number;
  description: string;
  status: string;
  source: string;
  isDemo: boolean;
  createdAt: string;
  authorDisplayName: string;
  confirmationsCount: number;
}

interface ModerationAuditItem {
  id: string;
  reportId: string;
  reportCategory: string;
  reportIsDemo: boolean;
  action: string;
  reason: string | null;
  moderatorDisplayName: string;
  createdAt: string;
}

export function ModerationConsole() {
  const [reports, setReports] = useState<ModeratableReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<ModerationAuditItem[]>([]);
  const [reasonsById, setReasonsById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/moderation/reports", { cache: "no-store" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: { message?: string } };
        setErrorMsg(data.error?.message || "Unable to load moderation queue.");
        return;
      }
      const data = (await res.json()) as {
        reports: ModeratableReport[];
        recentActions: ModerationAuditItem[];
      };
      setReports(data.reports);
      setAuditLogs(data.recentActions);
      setErrorMsg(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/moderation/reports", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as {
          reports?: ModeratableReport[];
          recentActions?: ModerationAuditItem[];
          error?: { message?: string };
        };
        if (!active) return;
        if (!res.ok) {
          setErrorMsg(data.error?.message || "Unable to load moderation queue.");
          return;
        }
        setReports(data.reports ?? []);
        setAuditLogs(data.recentActions ?? []);
        setErrorMsg(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function applyAction(
    reportId: string,
    action: "HIDE" | "REJECT" | "RESTORE" | "RESOLVE"
  ) {
    const reason = reasonsById[reportId]?.trim();
    const res = await fetch(`/api/moderation/reports/${reportId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        ...(reason && reason.length >= 3 ? { reason } : {}),
      }),
    });
    if (res.ok) {
      setReasonsById((prev) => ({ ...prev, [reportId]: "" }));
      await loadQueue();
    } else {
      const err = (await res.json()) as { error?: { message?: string } };
      setErrorMsg(err.error?.message || "Moderation update failed.");
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            Moderator Workspace
          </p>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <ShieldAlert className="h-6 w-6 text-amber-600" aria-hidden="true" />
            Community Report Moderation &amp; Audit Log
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Every hide, reject, restore, or resolve action is permanently recorded in{" "}
            <code className="font-mono">ModerationAction</code>.
          </p>
        </div>
      </header>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-slate-200/70" />
      ) : (
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <h2 className="text-sm font-bold text-slate-900">
              Reports ({reports.length})
            </h2>
            {reports.map((rep) => (
              <article
                key={rep.id}
                className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                      {rep.isDemo ? "DEMO" : "COMMUNITY"}
                    </span>
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                      {rep.status}
                    </span>
                    <span className="font-semibold text-slate-800">{rep.category}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Severity {rep.severity}/5 · {rep.confirmationsCount} confirmations
                  </span>
                </div>

                <p className="text-slate-700">{rep.description}</p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    aria-label={`Audit reason for report ${rep.id}`}
                    placeholder="Optional audit note (min 3 chars)..."
                    value={reasonsById[rep.id] ?? ""}
                    onChange={(e) =>
                      setReasonsById((prev) => ({ ...prev, [rep.id]: e.target.value }))
                    }
                    className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void applyAction(rep.id, "RESOLVE")}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Resolve
                  </button>
                  <button
                    type="button"
                    onClick={() => void applyAction(rep.id, "HIDE")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <EyeOff className="h-3 w-3" /> Hide
                  </button>
                  <button
                    type="button"
                    onClick={() => void applyAction(rep.id, "REJECT")}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                  >
                    <XCircle className="h-3 w-3" /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => void applyAction(rep.id, "RESTORE")}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    <RotateCcw className="h-3 w-3" /> Restore
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="space-y-3 lg:col-span-5">
            <h2 className="text-sm font-bold text-slate-900">
              Recent Audit Trail ({auditLogs.length})
            </h2>
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No moderation actions recorded yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="border-b border-slate-100 pb-2 text-xs last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {log.action} · {log.reportCategory}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      By {log.moderatorDisplayName}
                      {log.reason ? ` — "${log.reason}"` : ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
