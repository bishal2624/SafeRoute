import React from "react";

export function BrandLogo({
  className = "h-8 w-8",
  showWordmark = true,
  compact = false,
}: {
  className?: string;
  showWordmark?: boolean;
  compact?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="9" fill="#F6B51E" />
        <path
          d="M16 6.2L8.4 9.5V16.1C8.4 21.1 11.7 25.2 16 26.7C20.3 25.2 23.6 21.1 23.6 16.1V9.5L16 6.2Z"
          fill="#14161B"
        />
        <path
          d="M12.2 20.1C12.2 17.5 14.8 17.1 16 15.3C17.2 13.5 19.6 13.1 19.6 11"
          stroke="#F6B51E"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="12.2" cy="20.1" r="1.75" fill="#FFFFFF" />
        <circle cx="19.6" cy="11" r="1.75" fill="#F6B51E" />
      </svg>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className="font-sr-display text-[19px] font-semibold tracking-[-0.03em] text-[var(--sr-ink)]">
            SafeRoute
          </span>
          {!compact && (
            <span className="mt-0.5 text-[11px] font-medium text-[var(--sr-muted)]">
              Safer Journeys · PS 01
            </span>
          )}
        </span>
      )}
    </span>
  );
}
