"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Shield } from "lucide-react";

const SPLASH_SESSION_KEY = "sr_intro_splash_seen";

/**
 * Brief SafeRoute-branded arrival transition shown once per browser session on the homepage.
 * Non-blocking (pointer-events-none during fade) and automatically skipped on mobile widths
 * or when prefers-reduced-motion is enabled.
 */
export function SafeRouteSplash() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (pathname !== "/") return;
    if (typeof window === "undefined") return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isSmallScreen = window.matchMedia("(max-width: 767px)").matches;
    if (prefersReduced || isSmallScreen) return;

    try {
      if (window.sessionStorage.getItem(SPLASH_SESSION_KEY) === "1") return;
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
    } catch {
      // Ignore storage failures cleanly
    }

    const showFrame = window.requestAnimationFrame(() => {
      setVisible(true);
    });

    const fadeTimer = window.setTimeout(() => setFading(true), 1150);
    const hideTimer = window.setTimeout(() => setVisible(false), 1550);

    return () => {
      window.cancelAnimationFrame(showFrame);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [pathname]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[70] grid place-items-center transition-opacity duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        fading ? "opacity-0" : "opacity-100"
      }`}
      style={{
        background:
          "radial-gradient(65% 45% at 50% 42%, rgba(255,255,255,0.35), transparent 72%), #F6B51E",
      }}
    >
      <div className="flex flex-col items-center px-6 text-center text-[#14161B]">
        <span className="grid size-24 place-items-center rounded-[28px] bg-white shadow-[0_18px_30px_-14px_rgba(120,80,0,0.42)]">
          <svg
            viewBox="0 0 40 40"
            fill="none"
            className="size-16"
            aria-hidden="true"
          >
            <path
              d="M20 5L8 10.2V19.6C8 27.2 13 33.4 20 35.6C27 33.4 32 27.2 32 19.6V10.2L20 5Z"
              fill="#14161B"
            />
            <path
              d="M14 25.5C14 21.8 17.8 21.2 20 18.6C22.2 16 25.8 15.2 25.8 12"
              stroke="#F6B51E"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <circle cx="14" cy="25.5" r="2.4" fill="#FFFFFF" />
            <circle cx="25.8" cy="12" r="2.4" fill="#F6B51E" />
          </svg>
        </span>

        <span className="font-sr-display mt-6 text-[42px] leading-none font-semibold tracking-[-0.04em]">
          SafeRoute
        </span>
        <span className="mt-2 text-[15px] font-medium text-[#14161B]/75">
          Safer Journeys. Stronger Communities.
        </span>

        <div className="relative mt-10 h-0 w-48 border-t-2 border-dashed border-[#14161B]/35">
          <span className="sr-splash-walk absolute -top-2.5 left-0 inline-flex size-5 items-center justify-center rounded-full bg-[#14161B] text-[#F6B51E]">
            <Shield className="size-3" strokeWidth={2} />
          </span>
        </div>
      </div>
    </div>
  );
}
