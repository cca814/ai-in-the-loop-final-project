"use client";

import { useCallback, useRef, useState } from "react";
import { useProjectContext } from "@/app/contexts/projectContext";
import ReportEditor from "./ReportEditor";
import ProjectDetails from "./ProjectDetails";
import Presentation from "./Presentation";
import type {
  WorkspaceActions,
} from "../app/workspace-types";

export default function ReportWorkspace({
  actions,
}: {
  actions: WorkspaceActions;
}) {
  const busy = useRef(false);
  const { project } = useProjectContext();
  const [draft, setDraft] = useState<string | null>(null);
  const resetDraft = useCallback(() => setDraft(null), []);
  const [currentTab, setCurrentTab] = useState("report"); // report/presentation

  return (
    <main className="text-primary">
      <ProjectDetails
        actions={actions}
        busyRef={busy}
        onReportReplaced={resetDraft}
      />
      {currentTab === "report" ? (
        <ReportEditor
          key={project?.projectId}
          report={draft ?? project?.report ?? null}
          onReportChange={setDraft}
          onContinueToPresentation={() => {
            resetDraft();
            setCurrentTab("presentation");
          }}
        />
      ) : (
        <Presentation handleBack={() => setCurrentTab("report")} />
      )}
    </main>
  );
}
