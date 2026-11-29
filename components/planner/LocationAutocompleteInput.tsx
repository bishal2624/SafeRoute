"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Building2,
  GraduationCap,
  Landmark,
  LoaderCircle,
  MapPin,
  Route,
  Search,
  TrainFront,
  Trees,
  X,
} from "lucide-react";
import type { GeocodeCandidate, LatLng } from "./types";

interface LocationAutocompleteInputProps {
  id: string;
  value: string;
  selectedCoordinates: LatLng | null;
  mode: "live" | "demo";
  placeholder: string;
  searchAriaLabel: string;
  debounceMs?: number;
  minAutoChars?: number;
  onChangeText: (text: string) => void;
  onSelectCandidate: (candidate: GeocodeCandidate) => void;
  onClear?: () => void;
  onStatusMessage?: (msg: string | null) => void;
}

const CLIENT_GEOCODE_CACHE = new Map<string, GeocodeCandidate[]>();

function cacheKeyFor(mode: "live" | "demo", q: string) {
  return `${mode}:${q.trim().toLowerCase()}`;
}

function writeClientCache(key: string, results: GeocodeCandidate[]) {
  if (CLIENT_GEOCODE_CACHE.size >= 60) {
    const oldestKey = CLIENT_GEOCODE_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      CLIENT_GEOCODE_CACHE.delete(oldestKey);
    }
  }
  CLIENT_GEOCODE_CACHE.set(key, results);
}

function splitFallbackLabel(label: string): { title: string; subtitle: string } {
  const parts = label
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    title: parts[0] || label,
    subtitle: parts.slice(1, 4).join(", "),
  };
}

function CandidateIcon({ category }: { category?: string }) {
  const cls = "size-4 shrink-0 text-[var(--sr-safe)]";
  const cat = (category || "").toLowerCase();
  if (cat.includes("rail") || cat.includes("station") || cat.includes("transit")) {
    return <TrainFront className={cls} strokeWidth={1.6} aria-hidden="true" />;
  }
  if (cat.includes("univ") || cat.includes("college") || cat.includes("school")) {
    return <GraduationCap className={cls} strokeWidth={1.6} aria-hidden="true" />;
  }
  if (cat.includes("park") || cat.includes("garden") || cat.includes("leisure")) {
    return <Trees className={cls} strokeWidth={1.6} aria-hidden="true" />;
  }
  if (cat.includes("highway") || cat.includes("road") || cat.includes("street")) {
    return <Route className={cls} strokeWidth={1.6} aria-hidden="true" />;
  }
  if (cat.includes("amenity") || cat.includes("historic") || cat.includes("tourism")) {
    return <Landmark className={cls} strokeWidth={1.6} aria-hidden="true" />;
  }
  if (cat.includes("building") || cat.includes("office") || cat.includes("commercial")) {
    return <Building2 className={cls} strokeWidth={1.6} aria-hidden="true" />;
  }
  return <MapPin className={cls} strokeWidth={1.6} aria-hidden="true" />;
}

export function LocationAutocompleteInput({
  id,
  value,
  selectedCoordinates,
  mode,
  placeholder,
  searchAriaLabel,
  debounceMs = 450,
  minAutoChars = 3,
  onChangeText,
  onSelectCandidate,
  onClear,
  onStatusMessage,
}: LocationAutocompleteInputProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedLabelRef = useRef<string>(value);

  const [suggestions, setSuggestions] = useState<GeocodeCandidate[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasSearchedQuery, setHasSearchedQuery] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  // Synchronize external value changes (Swap, Use my location, Pick on map, Mode switch)
  useEffect(() => {
    lastCommittedLabelRef.current = value;
  }, [value, selectedCoordinates?.lat, selectedCoordinates?.lng]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Cleanup pending timers and in-flight requests on unmount or mode change
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      abortRef.current?.abort();
    };
  }, [mode]);

  const executeLookup = useCallback(
    async (rawQuery: string, autoSelectFirstOnManual = false) => {
      const q = rawQuery.trim();
      if (q.length < 2) {
        setSuggestions([]);
        setHasSearchedQuery(null);
        setErrorMsg(null);
        return;
      }

      const key = cacheKeyFor(mode, q);
      const cached = CLIENT_GEOCODE_CACHE.get(key);
      if (cached) {
        setSuggestions(cached);
        setHasSearchedQuery(q);
        setErrorMsg(null);
        setActiveIndex(cached.length > 0 ? 0 : -1);
        setIsOpen(true);
        onStatusMessage?.(null);

        if (autoSelectFirstOnManual && cached[0]) {
          onSelectCandidate(cached[0]);
          setIsOpen(false);
          setActiveIndex(-1);
        }
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setErrorMsg(null);
      setIsOpen(true);

      try {
        const res = await fetch("/api/geocode/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: q, mode }),
          signal: controller.signal,
        });

        const data = (await res.json()) as {
          candidates?: GeocodeCandidate[];
          error?: { message?: string };
        };

        if (controller.signal.aborted) return;

        if (!res.ok) {
          const msg = data.error?.message || "Location search failed. Try again or pick on map.";
          setErrorMsg(msg);
          setSuggestions([]);
          setHasSearchedQuery(q);
          onStatusMessage?.(msg);
          return;
        }

        const list = data.candidates ?? [];
        writeClientCache(key, list);
        setSuggestions(list);
        setHasSearchedQuery(q);
        setActiveIndex(list.length > 0 ? 0 : -1);
        setErrorMsg(null);
        onStatusMessage?.(null);

        if (autoSelectFirstOnManual && list[0]) {
          onSelectCandidate(list[0]);
          setIsOpen(false);
          setActiveIndex(-1);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        const msg = "Unable to reach location search right now. You can pick points on the map.";
        setErrorMsg(msg);
        setSuggestions([]);
        setHasSearchedQuery(q);
        onStatusMessage?.(msg);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [mode, onSelectCandidate, onStatusMessage]
  );

  const handleInputChange = (nextText: string) => {
    onChangeText(nextText);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const trimmed = nextText.trim();
    if (trimmed.length < minAutoChars) {
      abortRef.current?.abort();
      setLoading(false);
      setSuggestions([]);
      setHasSearchedQuery(null);
      setErrorMsg(null);
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }

    setIsOpen(true);
    debounceTimerRef.current = setTimeout(() => {
      void executeLookup(trimmed, false);
    }, debounceMs);
  };

  const commitCandidate = (candidate: GeocodeCandidate) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    abortRef.current?.abort();
    onSelectCandidate(candidate);
    setSuggestions([]);
    setErrorMsg(null);
    setHasSearchedQuery(null);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      if (!isOpen && suggestions.length > 0) {
        e.preventDefault();
        setIsOpen(true);
        setActiveIndex(0);
        return;
      }
      if (isOpen && suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      if (isOpen && suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === "Escape") {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setActiveIndex(-1);
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (isOpen && activeIndex >= 0 && suggestions[activeIndex]) {
        commitCandidate(suggestions[activeIndex]!);
      } else {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        void executeLookup(value, true);
      }
    }
  };

  const handleClear = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    abortRef.current?.abort();
    lastCommittedLabelRef.current = "";
    onChangeText("");
    onClear?.();
    setSuggestions([]);
    setErrorMsg(null);
    setHasSearchedQuery(null);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const activeOptionId =
    isOpen && activeIndex >= 0 && suggestions[activeIndex]
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  const showEmptyState =
    isOpen && !loading && !errorMsg && hasSearchedQuery !== null && suggestions.length === 0;

  const hasTextMismatch =
    Boolean(value.trim()) &&
    value.trim() !== lastCommittedLabelRef.current.trim() &&
    !loading;

  return (
    <div ref={containerRef}>
      <div className="relative">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              id={id}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              value={value}
              onChange={(e) => handleInputChange(e.target.value)}
              onFocus={() => {
                if (suggestions.length > 0 || errorMsg || showEmptyState) {
                  setIsOpen(true);
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className="h-10 w-full rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] pr-14 pl-3 text-xs text-[var(--sr-ink)] placeholder:text-[var(--sr-muted)] focus:border-[var(--sr-ink)] focus:bg-[var(--sr-card)] focus:outline-none"
            />

            <div className="absolute inset-y-0 right-2 flex items-center gap-1">
              {loading && (
                <LoaderCircle
                  className="size-3.5 animate-spin text-[var(--sr-safe)]"
                  aria-label="Searching locations"
                />
              )}
              {value.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label={`Clear ${id}`}
                  className="grid size-5 place-items-center rounded-md text-[var(--sr-muted)] hover:bg-[var(--sr-raised)] hover:text-[var(--sr-ink)]"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
                debounceTimerRef.current = null;
              }
              void executeLookup(value, true);
            }}
            disabled={loading}
            aria-label={searchAriaLabel}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] px-3 text-xs font-medium text-[var(--sr-ink)] hover:bg-[var(--sr-raised)] disabled:opacity-60"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Autocomplete Suggestions Dropdown */}
        {isOpen && (
          <div
            id={listboxId}
            role="listbox"
            aria-label="Location suggestions"
            className="absolute right-0 left-0 top-[calc(100%+4px)] z-[650] max-h-64 overflow-y-auto rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-1.5 shadow-[0_22px_48px_-16px_rgba(0,0,0,0.38)]"
          >
          {loading && suggestions.length === 0 && (
            <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-[var(--sr-secondary)]">
              <LoaderCircle className="size-3.5 animate-spin text-[var(--sr-safe)]" />
              <span>Searching matching places...</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 px-3 py-2.5 text-xs text-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
            >
              {errorMsg}
            </div>
          )}

          {showEmptyState && (
            <div className="px-3 py-2.5 text-xs text-[var(--sr-secondary)]">
              No matching places found for &ldquo;{hasSearchedQuery}&rdquo;. Try an area name or
              click <strong>Pick on map</strong>.
            </div>
          )}

          {suggestions.map((candidate, idx) => {
            const fallback = splitFallbackLabel(candidate.label);
            const title = candidate.title || fallback.title;
            const subtitle = candidate.subtitle ?? fallback.subtitle;
            const active = idx === activeIndex;

            return (
              <button
                key={candidate.id}
                id={`${listboxId}-opt-${idx}`}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  // Commit on pointer down before input loses focus
                  e.preventDefault();
                  commitCandidate(candidate);
                }}
                className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                  active
                    ? "bg-[var(--sr-raised)] text-[var(--sr-ink)]"
                    : "text-[var(--sr-ink)] hover:bg-[var(--sr-panel)]"
                }`}
              >
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--sr-panel)]">
                  <CandidateIcon category={candidate.placeCategory} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-[var(--sr-ink)]">
                    {title}
                  </span>
                  {subtitle && (
                    <span className="block truncate text-[11px] text-[var(--sr-muted)]">
                      {subtitle}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 shrink-0 font-mono text-[10px] text-[var(--sr-muted)] tabular-nums">
                  {candidate.lat.toFixed(2)}, {candidate.lng.toFixed(2)}
                </span>
              </button>
            );
          })}

            {suggestions.length > 0 && (
              <div className="mt-1 border-t border-[var(--sr-line)] px-2.5 pt-1.5 pb-1 text-[10px] text-[var(--sr-muted)]">
                {mode === "demo"
                  ? "Synthetic demonstration landmarks"
                  : "Geocoding results © OpenStreetMap contributors (Nominatim)"}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subtle status row showing exact locked coordinates or prompt */}
      <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-[var(--sr-muted)]">
        {selectedCoordinates ? (
          <span className="truncate font-mono tabular-nums">
            Coordinates: {selectedCoordinates.lat.toFixed(4)}, {selectedCoordinates.lng.toFixed(4)}
          </span>
        ) : (
          <span>Select a location suggestion or pick on map</span>
        )}
        {hasTextMismatch && !isOpen && (
          <span className="shrink-0 text-[var(--sr-accent-ink)]">Press Search or pick option</span>
        )}
      </div>
    </div>
  );
}
