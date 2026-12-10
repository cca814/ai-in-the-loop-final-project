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
import "./workspace.css";

export default function ReportWorkspace({
  actions,
}: {
  actions: WorkspaceActions;
}) {
  const [rangeChanged, setRangeChanged] = useState(false);
  const [reportStart, setReportStart] = useState<string | null>(null);
  const [report, setReport] = useState("");
  const [hasSlides, setHasSlides] = useState(false);
  const [presentationResetVersion, setPresentationResetVersion] = useState(0);
  const [pending, setPending] = useState("");
  const busy = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [currentTab, setCurrentTab] = useState("report"); // report/presentation
  const [generateReportError, setGenerateReportError] = useState("");
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  useEffect(() => {
    if (!report && !hasSlides) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [report, hasSlides]);

  const run = useCallback(
    async (label: string, operation: () => Promise<void>) => {
      if (busy.current) return;
      busy.current = true;
      setPending(label);
      setErrorMessage("");
      setNotice("");
      try {
        await operation();
      } catch (error) {
        setErrorMessage(
          error instanceof ReportError
            ? errorMessages[error.code]
            : "The operation could not be completed. Your current content has been kept.",
        );
      } finally {
        busy.current = false;
        setPending("");
      }
    },
    [],
  );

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
        setReportStart(selectedSnapshots[0]?.event_id ?? null);
        setHasSlides(false);
        setPresentationResetVersion((version) => version + 1);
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
    if (!value.trim()) {
      setReportStart(null);
      setRangeChanged(false);
    }
  }

  return (
    <main className="text-primary">
      <ProjectDetails
        actions={actions}
        hasDraft={!!report || hasSlides}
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
        <Presentation
          actions={actions}
          report={report}
          sourceChanged={rangeChanged}
          resetVersion={presentationResetVersion}
          onSlidesChange={setHasSlides}
          pending={pending}
          busyRef={busy}
          run={run}
          setNotice={setNotice}
        />
      )}
      {(pending || notice) && (
        <p className="reports-status" role="status">
          {pending ? pending + "..." : notice}
        </p>
      )}
      {errorMessage && (
        <p className="reports-error" role="alert">
          {errorMessage}
        </p>
      )}
    </main>
  );
}
