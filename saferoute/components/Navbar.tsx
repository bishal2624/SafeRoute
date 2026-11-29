"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, LogOut, Menu, Moon, ShieldAlert, Sun, UserCheck, X } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { useAuth } from "./AuthContext";
import { useTheme } from "./ThemeProvider";

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/planner", label: "Planner" },
  { href: "/#how-it-works", label: "How It Works" },
  { href: "/methodology", label: "Methodology" },
];

export function Navbar() {
  const pathname = usePathname();
  const { user, loading, signOut } = useAuth();
  const { theme, mounted, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const isHome = pathname === "/";
  const isModerator = user?.role === "MODERATOR" || user?.role === "ADMIN";
  const isDark = mounted && theme === "dark";
  const toggleAriaLabel = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <header
      className={`sticky top-0 z-50 px-3 pt-3 sm:px-4 lg:px-5 ${
        isHome ? "-mb-[76px]" : "pb-2"
      }`}
    >
      <div className="mx-auto max-w-7xl">
        <nav
          aria-label="Primary navigation"
          className={`relative flex h-14 items-center justify-between gap-3 rounded-2xl border px-3 transition-colors duration-200 sm:px-4 lg:h-16 ${
            scrolled || menuOpen
              ? "border-[var(--sr-line)] bg-[var(--sr-panel)]/92 shadow-[0_14px_34px_-20px_rgba(0,0,0,0.35)] backdrop-blur-md"
              : "border-[var(--sr-line)] bg-[var(--sr-panel)]/80 shadow-[0_10px_28px_-20px_rgba(0,0,0,0.28)] backdrop-blur-md"
          }`}
        >
          <Link
            href="/"
            className="shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/40"
          >
            <BrandLogo compact />
          </Link>

          {/* Desktop links */}
          <div className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((link) => {
              const active =
                link.href === "/"
                  ? pathname === "/"
                  : !link.href.includes("#") && pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[14px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/40 ${
                    active
                      ? "bg-[var(--sr-raised)] text-[var(--sr-ink)]"
                      : "text-[var(--sr-secondary)] hover:bg-[var(--sr-raised)]/70 hover:text-[var(--sr-ink)]"
                  }`}
                >
                  {active && (
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-[#F6B51E]" />
                  )}
                  {link.label}
                </Link>
              );
            })}
            {isModerator && (
              <Link
                href="/moderation"
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[14px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/40 ${
                  pathname === "/moderation"
                    ? "bg-[var(--sr-accent-soft)] text-[var(--sr-ink)]"
                    : "text-[var(--sr-accent-ink)] hover:bg-[var(--sr-accent-soft)]/70 hover:text-[var(--sr-ink)]"
                }`}
              >
                <ShieldAlert className="size-4" strokeWidth={1.6} aria-hidden="true" />
                Moderation
              </Link>
            )}
          </div>

          {/* Right auth + theme toggle + primary CTA */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={toggleAriaLabel}
              title={toggleAriaLabel}
              className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)]/85 text-[var(--sr-secondary)] transition-colors hover:bg-[var(--sr-raised)] hover:text-[var(--sr-ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/40"
            >
              {isDark ? (
                <Sun className="size-4 text-[#F6B51E]" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>

            <div className="hidden items-center gap-2 md:flex">
              {loading ? (
                <span className="h-9 w-24 animate-pulse rounded-xl bg-[var(--sr-raised)]" />
              ) : user ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--sr-line)] bg-[var(--sr-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--sr-ink)]">
                    <UserCheck
                      className="size-3.5 text-[var(--sr-safe)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {user.displayName}
                    {isModerator && (
                      <span className="rounded bg-[var(--sr-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--sr-accent-ink)]">
                        {user.role}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--sr-line)] bg-[var(--sr-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--sr-secondary)] transition hover:bg-[var(--sr-raised)] hover:text-[var(--sr-ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/40"
                  >
                    <LogOut className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              ) : (
                <Link
                  href="/auth"
                  className="inline-flex h-10 items-center rounded-[10px] px-3.5 text-[14px] font-medium text-[var(--sr-secondary)] transition-colors hover:bg-[var(--sr-raised)] hover:text-[var(--sr-ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/40"
                >
                  Sign In
                </Link>
              )}

              <Link
                href="/planner"
                className="sr-cta sr-cta-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/50"
              >
                <span aria-hidden="true" className="sr-cta-fill" />
                <span>Plan a Safe Route</span>
                <span aria-hidden="true" className="sr-cta-tile">
                  <ArrowUpRight className="sr-cta-arrow" strokeWidth={2.2} />
                </span>
              </Link>
            </div>

            {/* Mobile menu button */}
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="grid size-10 place-items-center rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] text-[var(--sr-ink)] transition hover:bg-[var(--sr-raised)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/40 md:hidden"
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </nav>

        {/* Mobile menu sheet */}
        {menuOpen && (
          <div className="mt-2 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-2 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.45)] md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => {
                const active =
                  link.href === "/"
                    ? pathname === "/"
                    : !link.href.includes("#") && pathname === link.href;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-11 items-center rounded-xl px-3 text-[15px] font-medium transition-colors ${
                      active
                        ? "bg-[var(--sr-raised)] text-[var(--sr-ink)]"
                        : "text-[var(--sr-secondary)] hover:bg-[var(--sr-panel)] hover:text-[var(--sr-ink)]"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
              <Link
                href="/sources"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-11 items-center rounded-xl px-3 text-[15px] font-medium text-[var(--sr-secondary)] hover:bg-[var(--sr-panel)] hover:text-[var(--sr-ink)]"
              >
                Data Sources
              </Link>
              <Link
                href="/privacy"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-11 items-center rounded-xl px-3 text-[15px] font-medium text-[var(--sr-secondary)] hover:bg-[var(--sr-panel)] hover:text-[var(--sr-ink)]"
              >
                Privacy &amp; Limits
              </Link>
              {isModerator && (
                <Link
                  href="/moderation"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-xl px-3 text-[15px] font-medium text-[var(--sr-accent-ink)] hover:bg-[var(--sr-accent-soft)]/50"
                >
                  Moderation Queue
                </Link>
              )}

              <div className="mt-1.5 grid grid-cols-2 gap-2 border-t border-[var(--sr-line)] pt-2">
                {user ? (
                  <>
                    <span className="flex min-h-11 items-center justify-center truncate rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] px-2 text-xs font-medium text-[var(--sr-ink)]">
                      {user.displayName}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void signOut();
                        setMenuOpen(false);
                      }}
                      className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--sr-line)] text-sm font-medium text-[var(--sr-ink)]"
                    >
                      Sign out
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/auth"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--sr-line)] text-sm font-medium text-[var(--sr-ink)]"
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/planner"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-11 items-center justify-center rounded-xl bg-[#14161B] px-3 text-sm font-medium text-white dark:bg-[#F6B51E] dark:text-[#14161B]"
                    >
                      Plan Route
                    </Link>
                  </>
                )}
              </div>
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
