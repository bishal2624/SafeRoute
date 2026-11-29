"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import type { AuthUser } from "@/components/AuthContext";
import type { LatLng, SafetyReportItem } from "./types";

const CATEGORY_OPTIONS: Array<{ value: SafetyReportItem["category"]; label: string }> = [
  { value: "POOR_LIGHTING", label: "Poor or broken lighting" },
  { value: "UNSAFE_CROSSING", label: "Unsafe crossing" },
  { value: "ROAD_HAZARD", label: "Road or sidewalk hazard" },
  { value: "OBSTRUCTION", label: "Obstruction or inaccessible path" },
  { value: "SUSPICIOUS_ACTIVITY", label: "Suspicious activity" },
  { value: "HARASSMENT", label: "Harassment or threatening behavior" },
  { value: "OTHER", label: "Other safety concern" },
];

const CATEGORY_LABELS: Record<SafetyReportItem["category"], string> = Object.fromEntries(
  CATEGORY_OPTIONS.map((c) => [c.value, c.label])
) as Record<SafetyReportItem["category"], string>;

function formatRelativeAge(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

interface ReportsPanelProps {
  user: AuthUser | null;
  mode: "live" | "demo";
  reports: SafetyReportItem[];
  loading: boolean;
  reportPin: LatLng | null;
  isPickingPin: boolean;
  filterCategory: string;
  filterStatus: string;
  filterSource: "community" | "demo" | "all";
  onChangeFilterCategory: (val: string) => void;
  onChangeFilterStatus: (val: string) => void;
  onChangeFilterSource: (val: "community" | "demo" | "all") => void;
  onStartPickPin: () => void;
  onFocusReport: (coords: LatLng) => void;
  onReportCreated: () => Promise<void>;
  onConfirmReport: (reportId: string) => Promise<void>;
  onResolveReport: (reportId: string) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
}

export function ReportsPanel({
  user,
  mode,
  reports,
  loading,
  reportPin,
  isPickingPin,
  filterCategory,
  filterStatus,
  filterSource,
  onChangeFilterCategory,
  onChangeFilterStatus,
  onChangeFilterSource,
  onStartPickPin,
  onFocusReport,
  onReportCreated,
  onConfirmReport,
  onResolveReport,
  onDeleteReport,
}: ReportsPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [category, setCategory] = useState<SafetyReportItem["category"]>("POOR_LIGHTING");
  const [severity, setSeverity] = useState(3);
  const [description, setDescription] = useState("");
  const [expiresInHours, setExpiresInHours] = useState<string>("72");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "ok"; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reportPin) {
      setFeedback({ type: "error", text: "Click 'Pick Pin on Map' to set report coordinates." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          severity,
          description,
          lat: reportPin.lat,
          lng: reportPin.lng,
          occurredAt: new Date().toISOString(),
          expiresInHours: expiresInHours === "none" ? null : Number(expiresInHours),
          isDemo: mode === "demo",
        }),
      });
      const data = (await res.json()) as {
        error?: { message?: string; details?: { issues?: Array<{ message: string }> } };
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text:
            data.error?.details?.issues?.[0]?.message ||
            data.error?.message ||
            "Unable to submit report.",
        });
        return;
      }

      setDescription("");
      setFormOpen(false);
      setFeedback({
        type: "ok",
        text: "Observation saved and labeled Unverified. Future route plans near this pin will include it.",
      });
      await onReportCreated();
    } catch {
      setFeedback({ type: "error", text: "Network error while saving observation." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--sr-ink)]">Community Observations</h2>
          <p className="text-[11px] text-[var(--sr-muted)]">
            All new reports start as <strong>Community-reported · Unverified</strong>.
          </p>
        </div>
        {user ? (
          <button
            type="button"
            onClick={() => {
              setFormOpen((v) => !v);
              setFeedback(null);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-teal-700"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {formOpen ? "Close" : "Add Report"}
          </button>
        ) : (
          <Link
            href="/auth?next=/planner"
            className="inline-flex items-center gap-1 rounded-xl border border-teal-600 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-900/30"
          >
            Sign in to report
          </Link>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`rounded-xl border p-2.5 text-xs ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-teal-200 bg-teal-50 text-teal-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {formOpen && user && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-panel)] p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--sr-ink)]">
              New {mode === "demo" ? "Synthetic Demo" : "Community"} Observation
            </span>
            <button
              type="button"
              onClick={onStartPickPin}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                isPickingPin
                  ? "border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-300"
                  : "border-[var(--sr-line)] bg-[var(--sr-card)] text-[var(--sr-secondary)] hover:bg-[var(--sr-raised)]"
              }`}
            >
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {isPickingPin ? "Click on map..." : "Pick Pin on Map"}
            </button>
          </div>

          <p className="text-[11px] text-[var(--sr-secondary)]">
            Selected pin:{" "}
            {reportPin ? (
              <span className="font-mono font-medium text-[var(--sr-ink)]">
                {reportPin.lat.toFixed(5)}, {reportPin.lng.toFixed(5)}
              </span>
            ) : (
              <span className="text-amber-700">None yet — click &ldquo;Pick Pin on Map&rdquo;.</span>
            )}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="rep-category" className="mb-1 block text-[11px] font-semibold text-[var(--sr-secondary)]">
                Category
              </label>
              <select
                id="rep-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as SafetyReportItem["category"])}
                className="w-full rounded-lg border border-[var(--sr-line)] bg-[var(--sr-card)] px-2.5 py-1.5 text-xs text-[var(--sr-ink)]"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rep-severity" className="mb-1 block text-[11px] font-semibold text-[var(--sr-secondary)]">
                Severity (1–5)
              </label>
              <select
                id="rep-severity"
                value={severity}
                onChange={(e) => setSeverity(Number(e.target.value))}
                className="w-full rounded-lg border border-[var(--sr-line)] bg-[var(--sr-card)] px-2.5 py-1.5 text-xs text-[var(--sr-ink)]"
              >
                <option value={1}>1 — Minor note</option>
                <option value={2}>2 — Low concern</option>
                <option value={3}>3 — Moderate</option>
                <option value={4}>4 — High concern</option>
                <option value={5}>5 — Severe hazard</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="rep-expiry" className="mb-1 block text-[11px] font-semibold text-[var(--sr-secondary)]">
              Auto-Expire (temporary hazards)
            </label>
            <select
              id="rep-expiry"
              value={expiresInHours}
              onChange={(e) => setExpiresInHours(e.target.value)}
              className="w-full rounded-lg border border-[var(--sr-line)] bg-[var(--sr-card)] px-2.5 py-1.5 text-xs text-[var(--sr-ink)]"
            >
              <option value="24">24 hours</option>
              <option value="72">72 hours (3 days)</option>
              <option value="168">7 days</option>
              <option value="none">No fixed expiry (decays by half-life)</option>
            </select>
          </div>

          <div>
            <label htmlFor="rep-desc" className="mb-1 block text-[11px] font-semibold text-[var(--sr-secondary)]">
              Description ({description.trim().length}/500)
            </label>
            <textarea
              id="rep-desc"
              rows={3}
              required
              minLength={12}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the street condition objectively (do NOT include personal names, phone numbers, or emails)."
              className="w-full rounded-lg border border-[var(--sr-line)] bg-[var(--sr-card)] p-2 text-xs text-[var(--sr-ink)]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-teal-600 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {submitting ? "Submitting..." : "Submit Observation"}
          </button>
        </form>
      )}

      {/* Filters */}
      <div className="grid grid-cols-3 gap-2">
        <select
          aria-label="Filter by category"
          value={filterCategory}
          onChange={(e) => onChangeFilterCategory(e.target.value)}
          className="rounded-lg border border-[var(--sr-line)] bg-[var(--sr-card)] px-2 py-1.5 text-xs text-[var(--sr-ink)]"
        >
          <option value="">All categories</option>
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={filterStatus}
          onChange={(e) => onChangeFilterStatus(e.target.value)}
          className="rounded-lg border border-[var(--sr-line)] bg-[var(--sr-card)] px-2 py-1.5 text-xs text-[var(--sr-ink)]"
        >
          <option value="UNVERIFIED">Active (Unverified)</option>
          <option value="RESOLVED">Resolved</option>
          <option value="">All active &amp; resolved</option>
        </select>

        <select
          aria-label="Filter by source"
          value={filterSource}
          onChange={(e) => onChangeFilterSource(e.target.value as "community" | "demo" | "all")}
          className="rounded-lg border border-[var(--sr-line)] bg-[var(--sr-card)] px-2 py-1.5 text-xs text-[var(--sr-ink)]"
        >
          <option value="community">Live Community</option>
          <option value="demo">Synthetic Demo</option>
          <option value="all">Both Sources</option>
        </select>
      </div>

      {/* Report List */}
      {loading ? (
        <div className="space-y-2">
          <div className="h-20 animate-pulse rounded-xl bg-[var(--sr-raised)]" />
          <div className="h-20 animate-pulse rounded-xl bg-[var(--sr-raised)]" />
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] p-4 text-center text-xs text-[var(--sr-secondary)]">
          No reports match the current filters. Remember: absence of reports does not mean absence
          of risk.
        </div>
      ) : (
        <div className="space-y-2.5">
          {reports.map((rep) => (
            <article
              key={rep.id}
              className="rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-3 text-xs shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      rep.isDemo
                        ? "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-300"
                        : "bg-[var(--sr-ink)] text-[var(--sr-page)]"
                    }`}
                  >
                    {rep.isDemo ? "SYNTHETIC DEMO" : "Community-reported"}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      rep.status === "RESOLVED"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    {rep.status === "UNVERIFIED" ? "Unverified" : rep.status}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--sr-muted)]">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {formatRelativeAge(rep.occurredAt)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onFocusReport({ lat: rep.lat, lng: rep.lng })}
                className="mt-1.5 block text-left font-semibold text-[var(--sr-ink)] hover:text-teal-700"
              >
                {CATEGORY_LABELS[rep.category]} · Severity {rep.severity}/5
              </button>
              <p className="mt-1 leading-relaxed text-[var(--sr-secondary)]">{rep.description}</p>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--sr-line)] pt-2">
                <span className="text-[11px] text-[var(--sr-muted)]">
                  Confirmations: <strong>{rep.confirmationsCount}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {rep.status === "UNVERIFIED" && user && (
                    <button
                      type="button"
                      disabled={rep.viewerHasConfirmed}
                      onClick={() => void onConfirmReport(rep.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--sr-line)] px-2 py-1 text-[11px] font-semibold text-[var(--sr-secondary)] hover:bg-[var(--sr-raised)] disabled:bg-teal-50 disabled:text-teal-800 dark:disabled:bg-teal-900/30 dark:disabled:text-teal-300"
                    >
                      <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                      {rep.viewerHasConfirmed ? "Confirmed" : "Still present"}
                    </button>
                  )}
                  {rep.isMine && rep.status === "UNVERIFIED" && (
                    <button
                      type="button"
                      onClick={() => void onResolveReport(rep.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Resolve
                    </button>
                  )}
                  {rep.isMine && (
                    <button
                      type="button"
                      aria-label="Delete report"
                      onClick={() => void onDeleteReport(rep.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] p-3 text-[11px] text-[var(--sr-secondary)]">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
        <span>
          Peer confirmations indicate another user also observed an issue; they do not represent
          official verification.
        </span>
      </div>
    </div>
  );
}
