"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ReportEditor from "./ReportEditor";
import ProjectDetails from "./ProjectDetails";
import Presentation from "./Presentation";
import { ReportError, errorMessages } from "../app/workspace-errors";
import type {
  WorkspaceActions,
  WorkspaceSnapshot,
} from "../app/workspace-types";

export default function ReportWorkspace({
  actions,
}: {
  actions: WorkspaceActions;
}) {
  const [report, setReport] = useState("");
  const busy = useRef(false);
  const [currentTab, setCurrentTab] = useState("report"); // report/presentation
  const [generateReportError, setGenerateReportError] = useState("");
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  useEffect(() => {
    if (!report) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [report]);

  const handleGenerateReport = useCallback(
    async (
      projectId: string,
      selectedSnapshots: WorkspaceSnapshot[],
      brief: string,
    ) => {
      if (busy.current) return;
      if (
        report &&
        !window.confirm(
          "Regenerating will replace the current report. Continue?",
        )
      )
        return;
      busy.current = true;
      setIsGeneratingReport(true);
      setGenerateReportError("");
      try {
        const states = await actions.loadRangeStates(
          projectId,
          selectedSnapshots,
        );
        const result = await actions.generateReport({ states, brief });
        if (!result.trim()) throw new ReportError("empty_report");
        setReport(result);
      } catch (error) {
        setGenerateReportError(
          error instanceof ReportError
            ? errorMessages[error.code]
            : "The operation could not be completed. Your current content has been kept.",
        );
      } finally {
        setIsGeneratingReport(false);
        busy.current = false;
      }
    },
    [actions, report],
  );

  function editReport(value: string) {
    if (value === report) return;
    setReport(value);
  }

  return (
    <main className="text-primary">
      <ProjectDetails
        actions={actions}
        hasDraft={!!report}
        handleGenerateReport={handleGenerateReport}
        busyRef={busy}
        generateReportError={generateReportError}
        isGeneratingReport={isGeneratingReport}
        setReport={setReport}
      />
      {currentTab === "report" ? (
        <ReportEditor
          report={report}
          onChange={editReport}
          handleContinue={() => setCurrentTab("presentation")}
        />
      ) : (
        <Presentation handleBack={() => setCurrentTab("report")} />
      )}
    </main>
  );
}
