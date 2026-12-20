import { lazy, Suspense } from "react";
import { PortalShell } from "../../components/layout/PortalShell";

// The Lab (React Flow + 300 components) is heavy, so load it only when this page opens.
const ExperimentLab = lazy(() => import("../../features/lab/ExperimentLab"));

export default function ExperimentLabPage() {
  return (
    <PortalShell
      title="AI Experiment Lab"
      subtitle="Drag components onto the canvas, wire them up, and let AI predict whether your circuit, reaction or program works"
    >
      <div
        className="sb-card overflow-hidden p-0"
        style={{ height: "calc(100vh - 220px)", minHeight: 560 }}
      >
        <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading the Experiment Lab…</div>}>
          <ExperimentLab />
        </Suspense>
      </div>
    </PortalShell>
  );
}
