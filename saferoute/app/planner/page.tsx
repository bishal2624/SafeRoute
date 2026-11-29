import { Suspense } from "react";
import { PlannerWorkspace } from "@/components/planner/PlannerWorkspace";

export default function PlannerPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-600">Loading SafeRoute journey planner...</div>
      }
    >
      <PlannerWorkspace />
    </Suspense>
  );
}
