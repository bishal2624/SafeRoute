import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getSessionUser, isModeratorRole } from "@/lib/auth/session";
import { ModerationConsole } from "@/components/moderation/ModerationConsole";

export default async function ModerationPage() {
  const user = await getSessionUser();

  if (!user || !isModeratorRole(user.role)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-rose-200 bg-[var(--sr-card)] p-8 text-center shadow-xs dark:border-rose-500/35">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-bold text-[var(--sr-ink)]">
            Moderator Access Required (403)
          </h1>
          <p className="mt-2 text-sm text-[var(--sr-secondary)]">
            Only accounts with an explicit <strong className="text-[var(--sr-ink)]">MODERATOR</strong> or{" "}
            <strong className="text-[var(--sr-ink)]">ADMIN</strong> role may review or moderate community safety observations.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/auth?next=/moderation"
              className="rounded-xl bg-[#14161B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#242730] dark:bg-[var(--sr-raised)] dark:text-[var(--sr-ink)] dark:border dark:border-[var(--sr-line)]"
            >
              Sign in with moderator account
            </Link>
            <Link
              href="/planner"
              className="rounded-xl border border-[var(--sr-line)] px-4 py-2 text-xs font-semibold text-[var(--sr-secondary)] hover:bg-[var(--sr-panel)] hover:text-[var(--sr-ink)]"
            >
              Return to planner
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <ModerationConsole />;
}
