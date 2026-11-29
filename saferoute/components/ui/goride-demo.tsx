"use client";

import { useState } from "react";
import GoRide from "@/components/ui/goride";

function avatarDataUri(initials: string, bg: string, fg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="0 0 112 112"><rect width="112" height="112" rx="56" fill="${bg}"/><text x="56" y="64" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="38" font-weight="700" fill="${fg}">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_RIDERS = [
  { name: "Ananya R.", src: avatarDataUri("AR", "#FDEFC8", "#14161B") },
  { name: "Marcus T.", src: avatarDataUri("MT", "#DCE5E9", "#14161B") },
  { name: "Priya K.", src: avatarDataUri("PK", "#E1E6D3", "#14161B") },
  { name: "Daniel W.", src: avatarDataUri("DW", "#EFE8DC", "#14161B") },
];

export function GoRideDemo() {
  const [reducedMotion, setReducedMotion] = useState<boolean | undefined>(undefined);

  return (
    <div className="relative">
      <GoRide
        brand={{ name: "GoRide", href: "/showcase" }}
        nav={{
          links: [
            { label: "Ride", href: "/showcase#gr-title" },
            { label: "SafeRoute Planner", href: "/planner" },
            { label: "Methodology", href: "/methodology" },
            { label: "Home", href: "/" },
          ],
          signIn: { label: "Sign in", href: "/auth" },
          cta: { label: "Plan safe route", hover: "Open planner", href: "/planner" },
        }}
        copy={{
          headline: "The city,",
          phrases: ["on your schedule.", "around every corner.", "waiting outside."],
          phraseEvery: 2.8,
          lede: "Tap anywhere on the city map to preview a drop-off, switch vehicle tiers, and hold Book inside the live phone lens to dispatch your ride.",
          primary: { label: "Open SafeRoute Planner", hover: "Compare routes", href: "/planner" },
          secondary: { label: "Explore demo map", href: "/planner?mode=demo" },
          stores: [
            { id: "ios", label: "iOS", href: "/showcase#gr-title" },
            { id: "android", label: "Android", href: "/showcase#gr-title" },
          ],
          rating: "4.9",
          ratingNote: "from 12,400+ trips",
          stat: { value: "2.4 min", label: "avg. pickup" },
          riders: DEMO_RIDERS,
        }}
        live={{
          cities: [
            { name: "Pune", rides: 1428 },
            { name: "Bengaluru", rides: 2894 },
            { name: "Mumbai", rides: 3612 },
          ],
          every: 3.2,
        }}
        driver={{
          name: "Carlos M.",
          initials: "CM",
          rating: "4.94",
          trips: "1,840 trips",
          plate: "MH 12 GR 4021",
          pin: "4829",
        }}
        payment={{
          method: "Apple Pay",
          note: "Personal · •••• 4242",
        }}
        tagline="City transit, live on your map"
        reducedMotion={reducedMotion}
      />

      <div className="fixed right-4 bottom-4 z-[60] flex items-center gap-2 rounded-full border border-[#14161B]/10 bg-[#F8F5EE]/95 px-3 py-1.5 text-xs text-[#14161B] shadow-md backdrop-blur">
        <span className="font-semibold">UI Component Demo</span>
        <button
          type="button"
          onClick={() => setReducedMotion((prev) => !prev)}
          className="cursor-pointer rounded-full bg-[#14161B] px-2.5 py-0.5 font-medium text-white transition hover:opacity-85"
        >
          {reducedMotion ? "Reduced motion: On" : "Reduced motion: Auto"}
        </button>
      </div>
    </div>
  );
}

export default GoRideDemo;
