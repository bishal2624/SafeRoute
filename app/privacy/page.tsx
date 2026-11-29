import { AlertTriangle, Lock, Shield, Trash2 } from "lucide-react";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
      <header className="space-y-3 border-b border-[var(--sr-line)] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sr-safe)]">
          Responsible Design &amp; Boundaries
        </p>
        <h1 className="font-sr-display text-3xl font-semibold tracking-tight text-[var(--sr-ink)]">
          Privacy, Safety &amp; Technical Limitations
        </h1>
        <p className="text-sm leading-relaxed text-[var(--sr-secondary)] sm:text-base">
          SafeRoute is built on data minimization, explicit consent, and transparent communication
          of what software and public map data can—and cannot—do.
        </p>
      </header>

      <div className="grid gap-5 sm:grid-cols-2">
        <section className="rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--sr-ink)]">
            <Lock className="h-4 w-4 text-[var(--sr-safe)]" aria-hidden="true" />
            Account &amp; Share-Token Privacy
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-relaxed text-[var(--sr-secondary)]">
            <li>Passwords are hashed with bcrypt (12 rounds) and never stored in plaintext.</li>
            <li>
              Session and journey-share tokens are cryptographically random (256-bit) and stored
              only as SHA-256 hashes in PostgreSQL.
            </li>
            <li>
              Public shared journey pages (<code className="font-mono">/share/[token]</code>) never
              expose the owner&apos;s email, user ID, password, or unrelated journeys, and contain no
              third-party tracking cookies.
            </li>
            <li>
              Share links expire automatically (default 24h) and can be revoked immediately by the
              journey owner.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--sr-ink)]">
            <Trash2 className="h-4 w-4 text-[var(--sr-safe)]" aria-hidden="true" />
            Location Collection &amp; Retention
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-relaxed text-[var(--sr-secondary)]">
            <li>
              Route searches and planner queries are NOT saved as user location histories by default.
            </li>
            <li>
              Live browser geolocation during an active journey is strictly opt-in via explicit
              button click and stops automatically when disabled or when the journey ends.
            </li>
            <li>
              Journey location points are automatically pruned after the configured retention window
              (default 48 hours).
            </li>
            <li>
              Precise user coordinates and share tokens are omitted from application error logs.
            </li>
          </ul>
        </section>
      </div>

      <section className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-950 dark:border-rose-500/35 dark:bg-rose-950/45 dark:text-rose-100">
        <h2 className="flex items-center gap-2 text-base font-bold text-rose-900 dark:text-rose-200">
          <AlertTriangle className="h-5 w-5 text-rose-700 dark:text-rose-300" aria-hidden="true" />
          Emergency Service &amp; Browser Tracking Limitations
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-relaxed text-rose-900 dark:text-rose-200/90">
          <li>
            <strong>No Automatic Emergency Dispatch:</strong> Triggering SOS marks the journey as
            SOS on the shared page for trusted viewers—it does NOT automatically dial, message, or
            dispatch police, ambulance, or emergency services.
          </li>
          <li>
            <strong>No SMS/Email Auto-Delivery:</strong> Creating a share link does not notify anyone
            automatically; you must send the copied link to your trusted contact yourself.
          </li>
          <li>
            <strong>Browser Throttling:</strong> Mobile browsers aggressively throttle or suspend
            JavaScript timers and <code className="font-mono">geolocation.watchPosition</code> when
            tabs are backgrounded or screens lock. Shared pages display an explicit{" "}
            <em>Stale</em> warning whenever the latest ping is 5+ minutes old.
          </li>
        </ul>
      </section>

      <section className="rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-[var(--sr-ink)]">
          <Shield className="h-4 w-4 text-[var(--sr-safe)]" aria-hidden="true" />
          Anti-Abuse, Inclusivity &amp; Demonstration Disclosure
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-relaxed text-[var(--sr-secondary)]">
          <li>
            SafeRoute never collects or scores protected characteristics (gender, ethnicity,
            religion, disability, or demographic profiles).
          </li>
          <li>
            Community observations are visibly marked <strong>Unverified</strong> and reject phone
            numbers, email addresses, or personal identifying accusations. Moderators log every hide,
            reject, restore, or resolve decision in an immutable audit table.
          </li>
          <li>
            Demonstration Mode uses explicitly synthetic corridors and synthetic incidents marked{" "}
            <code className="font-mono">isDemo=true</code>, strictly separated from live community
            records unless explicitly toggled by the user.
          </li>
        </ul>
      </section>
    </div>
  );
}
