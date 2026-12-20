import { useCallback, useEffect, useState } from "react";
import type { RefObject } from "react";
import type {
  WorkspaceActions,
  WorkspaceProject,
  WorkspaceSnapshot,
} from "@/app/workspace-types";
import { ReportError, errorMessages } from "../app/workspace-errors";
import StateTimeline from "./StateTimeline";
import { defaultBrief } from "@/lib/reports/prompt";
import settingIcon from "@/app/assets/setting.svg";
import downArrowIcon from "@/app/assets/down-arrow.svg";
import refreshIcon from "@/app/assets/refresh.svg";
import Image from "next/image";
import SnapshotDetail from "./SnapshotDetail";
import { useProjectContext } from "@/app/contexts/projectContext";
import { generateReport, getReport } from "@/app/api-client";

interface ProjectDetailsProp {
  actions: WorkspaceActions;
  busyRef: RefObject<boolean>;
  onReportReplaced: () => void;
}

const countStates = (count: number) =>
  `${count} ${count === 1 ? "state" : "states"}`;

export default function ProjectDetails({
  actions,
  busyRef,
  onReportReplaced,
}: ProjectDetailsProp) {
  const { listProjects, listStates } = actions;
  const [selectedProject, setSelectedProject] =
    useState<WorkspaceProject | null>(null);
  const [brief, setBrief] = useState(defaultBrief);
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [isLoadingProjectList, setIsLoadingProjectList] = useState(true);
  const [listProjectError, setListProjectError] = useState<string | null>(null);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [loadProjectError, setLoadProjectError] = useState<string | null>(null);
  const [generateReportError, setGenerateReportError] = useState("");
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [snapshots, setSnapshots] = useState<WorkspaceSnapshot[]>([]);
  const [rangeStart, setRangeStart] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const [selectedSnapshot, setSelectedSnapshot] =
    useState<WorkspaceSnapshot | null>(null);
  const { project, setProject } = useProjectContext();
  const isBusy = isLoadingProjectList || isLoadingProject || isGeneratingReport;

  const loadProjectList = useCallback(
    async () => {
      try {
        const result = await listProjects();
        setProjects(result);
        setListProjectError(null);
        setSelectedProject(
          (previous) =>
            result.find((project) => project.id === previous?.id) ?? null,
        );
      } catch (error) {
        const message =
          error instanceof ReportError
            ? errorMessages[error.code]
            : "The operation could not be completed. Your current content has been kept.";
        setListProjectError(message);
      } finally {
        setIsLoadingProjectList(false);
        busyRef.current = false;
      }
    },
    [listProjects, busyRef],
  );

  const handleListProjects = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setIsLoadingProjectList(true);
    setListProjectError(null);
    await loadProjectList();
  }, [loadProjectList, busyRef]);

  useEffect(() => {
    if (busyRef.current) return;
    busyRef.current = true;

    void loadProjectList()
    return () => {
      busyRef.current = false;
    };
  }, [loadProjectList, busyRef]);

  const handleLoadProject = useCallback(async () => {
    if (busyRef.current) return;

    if (
      !selectedProject?.id ||
      !projects.some((project) => project.id === selectedProject?.id)
    ) {
      setLoadProjectError("Please choose an existing project.");
      return;
    }
    if (
      project?.report &&
      !window.confirm(
        "Loading a project will clear the current report and slides. Continue?",
      )
    )
      return;
    const id = selectedProject.id.trim();
    busyRef.current = true;
    setIsLoadingProject(true);
    setLoadProjectError(null);
    try {
      const [history, report] = await Promise.all([
        listStates(id).catch((error) => {
          // An incomplete history must not disable the existing latest-State workflow.
          if (
            error instanceof ReportError &&
            error.code === "history_truncated"
          ) {
            return null;
          }
          throw error;
        }),
        selectedProject.hasReport ? getReport(id) : Promise.resolve(null),
      ]);

      if (history === null) {
        throw new ReportError("invalid_response");
      }

      setSnapshots(history ?? []);
      setRangeStart(history ? history.length - 1 : 0);
      setProject({
        projectId: id,
        projectName: selectedProject.name,
        report,
        slideUrl: selectedProject.hasSlide
          ? `/slides/${encodeURIComponent(selectedProject.id)}`
          : null,
      });
      onReportReplaced();
    } catch (error) {
      const message =
        error instanceof ReportError
          ? errorMessages[error.code]
          : "The operation could not be completed. Your current content has been kept.";
      setLoadProjectError(message);
    } finally {
      setIsLoadingProject(false);
      busyRef.current = false;
    }
  }, [listStates, busyRef, projects, selectedProject, project?.report, setProject, onReportReplaced]);

  const handleGenerateReport = async () => {
    if (busyRef.current || !project) return;
    if (
      project?.report &&
      !window.confirm("Regenerating will replace the current report. Continue?")
    )
      return;
    busyRef.current = true;
    setIsGeneratingReport(true);
    setGenerateReportError("");
    try {
      const start = snapshots[rangeStart];
      const end = snapshots.at(-1);

      if (!start || !end) return;

      const result = await generateReport(
        project.projectId,
        brief,
        start.event_id,
        end.event_id,
      );

      if (!result.trim()) throw new ReportError("empty_report");
      setProject((prev) => {
        if (!prev) return;
        return {
          ...prev,
          report: result,
          slideUrl: null,
        };
      });
      onReportReplaced();
      setShowDetails(false);
    } catch (error) {
      setGenerateReportError(
        error instanceof ReportError
          ? errorMessages[error.code]
          : "The operation could not be completed. Your current content has been kept.",
      );
    } finally {
      setIsGeneratingReport(false);
      busyRef.current = false;
    }
  };

  return (
    <>
      <header className="flex items-center justify-between px-8 h-16 bg-white">
        <div className="flex gap-8 items-center">
          <div className="flex items-center justify-center gap-2.5">
            <div className="h-7 w-7 flex items-center justify-center text-primary text-xs font-bold bg-[#F6F6F4] border border-[#C9CBCD]">
              {project?.projectName.slice(0, 1).toUpperCase() ?? "—"}
            </div>
            <div className="flex-col items-center justify-center gap-0.5">
              <p className="text-ui-caption font-normal text-[#7a7e82]">Loaded project</p>
              <p className="text-ui-control font-semibold">
                {project?.projectName ?? "None"}
              </p>
            </div>
          </div>
          <p>|</p>
          <div className="flex-col items-center justify-center gap-0.5">
            <p className="text-ui-caption font-normal text-[#7a7e82]">Report range</p>
            <p className="text-ui-control font-semibold">
              {snapshots.length > 0
                ? `PR #${snapshots[rangeStart].pull_request.number} - #${snapshots.at(-1)?.pull_request.number} · ${countStates(snapshots.length - rangeStart)}`
                : "Not available"}
            </p>
          </div>
        </div>
        <button
          className="flex gap-2 items-center justify-center cursor-pointer"
          onClick={() => setShowDetails((prev) => !prev)}
        >
          <Image src={settingIcon} alt="" />
          <p className="text-ui-control font-semibold">Project & range</p>
          <Image src={downArrowIcon} alt="" />
        </button>
      </header>
      {showDetails && (
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] px-8 py-6 border-b border-stroke">
          <div className="min-w-0 sm:pr-9">
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-ui-section-title font-normal font-ui">Project</h2>
                <p className="text-ui-tight font-normal font-ui text-[#6c7074] mt-1">
                  Refresh the list or load the latest project history.
                </p>
                {listProjectError && (
                  <p className="text-ui-error font-normal font-ui text-[#9b3037] mt-2" role="alert">
                    {listProjectError}
                  </p>
                )}
              </div>
              <button
                className="flex items-center justify-center w-8 h-8 bg-white border border-stroke cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                onClick={handleListProjects}
                disabled={isBusy}
                aria-label={
                  isLoadingProjectList ? "Loading projects" : "Refresh projects"
                }
              >
                <Image src={refreshIcon} alt="" />
              </button>
            </div>
            <div className="mt-4">
              <p className="text-ui-compact font-semibold font-ui mb-1.5">Selected project</p>
              <select
                aria-label="Available projects"
                className="border border-stroke w-full h-10 pl-3 text-ui-control font-normal font-ui bg-white disabled:opacity-45"
                disabled={isBusy}
                value={
                  projects.some((project) => project.id === selectedProject?.id)
                    ? (selectedProject?.id ?? "")
                    : ""
                }
                onChange={(event) => {
                  setSelectedProject(
                    projects.find(
                      (project) => project.id === event.target.value,
                    ) ?? null,
                  );
                  setSnapshots([]);
                  setRangeStart(0);
                  setSelectedSnapshot(null);
                  setLoadProjectError(null);
                  setProject(undefined);
                  onReportReplaced();
                }}
              >
                <option className="text-ui-control font-normal font-ui" value="">
                  {isLoadingProjectList
                    ? "Loading projects…"
                    : !projects.length
                      ? "No projects available"
                      : "Choose a project..."}
                </option>
                {projects.map((project) => (
                  <option
                    key={project.id}
                    value={project.id}
                    className="text-ui-control font-normal font-ui"
                  >
                    {projects.some(
                      (other) =>
                        other.id !== project.id && other.name === project.name,
                    )
                      ? `${project.name} (${project.id})`
                      : project.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              className="mt-2.5 text-ui-control font-semibold font-ui flex items-center justify-center w-full h-10 border border-stroke bg-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
              onClick={handleLoadProject}
              disabled={isBusy || !selectedProject?.id}
            >
              {isLoadingProject ? "Loading project…" : "Load project"}
            </button>
            {loadProjectError && (
              <p className="text-ui-error font-normal font-ui text-[#9b3037] mt-2" role="alert">
                {loadProjectError}
              </p>
            )}
          </div>
          <div className="min-w-0 mt-6 sm:mt-0 sm:pl-9 sm:border-l lg:pr-9 border-stroke">
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-ui-section-title font-normal font-ui">History range</h2>
                <p className="text-ui-tight font-normal font-ui text-[#6c7074] mt-1">
                  Choose the first state. The latest loaded state is fixed.{" "}
                </p>
              </div>
              <p className="text-ui-tight font-normal font-ui text-[#6c7074]">
                {countStates(
                  snapshots.length > 0 ? snapshots.length - rangeStart : 0,
                )}
              </p>
            </div>
            {snapshots.length <= 0 ? (
              <div className="w-full h-20 flex items-center justify-center text-ui-compact font-normal font-ui text-[#74787b] border border-dashed border-stroke mt-4">
                Load a project to see its merged PR history.
              </div>
            ) : (
              <>
                <StateTimeline
                  snapshots={snapshots}
                  start={rangeStart}
                  disabled={isBusy || snapshots.length === 0}
                  onChange={setRangeStart}
                />
                <p className="text-ui-tight font-normal font-ui text-[#6c7074] mt-1 pb-4 border-b border-stroke">
                  {snapshots.length === 1
                    ? "This project has one state, so the report covers that PR only."
                    : `Scroll horizontally to browse ${countStates(snapshots.length)}.`}
                </p>
                <details className="text-ui-compact font-semibold font-ui mt-4 cursor-pointer">
                  <summary>View state details</summary>
                  <div className="max-h-30 overflow-auto mt-2">
                    {snapshots.slice(rangeStart).map((snapshot) => (
                      <button
                        key={snapshot.event_id}
                        className="flex px-2.5 py-2 justify-between border border-b-0 last:border-b border-stroke w-full bg-white cursor-pointer"
                        onClick={() => setSelectedSnapshot(snapshot)}
                      >
                        <div className="text-left">
                          <p className="text-ui-micro font-bold font-ui mb-0.5">
                            PR # {snapshot.pull_request.number}
                          </p>
                          <p className="text-ui-micro font-normal font-ui text-[#777b7f]">
                            {snapshot.pull_request.title}
                          </p>
                        </div>
                        <p className="text-ui-micro font-normal font-ui text-[#777b7f]">
                          {snapshot.source_commit_sha.slice(0, 7)}
                        </p>
                      </button>
                    ))}
                  </div>
                </details>
              </>
            )}
          </div>
          <div className="min-w-0 mt-6 pt-6 border-t border-stroke sm:col-span-2 lg:col-span-1 lg:mt-0 lg:pt-0 lg:border-t-0 lg:border-l lg:pl-9">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h2 className="text-ui-section-title font-normal font-ui">Report brief</h2>
                <p className="text-ui-tight font-normal font-ui text-[#6c7074] mt-1">
                  Tell the generator what the report should emphasize.
                </p>
              </div>
              <p className={`text-ui-tight font-normal font-ui ${brief.trim().length >= 4000 ? "text-[#9b3037]" : "text-[#6c7074]"}`}>{brief.length}/4000</p>
            </div>
            <textarea
              className="p-2.5 h-28 w-full text-ui-control font-normal font-ui border border-stroke bg-white disabled:opacity-45"
              value={brief}
              onChange={(e) => {
                if (e.target.value.trim().length <= 4000) {
                  setBrief(e.target.value);
                }
              }}
              disabled={isBusy || snapshots.length <= 0}
            ></textarea>
            <button
              className="mt-2.5 text-ui-control font-semibold font-ui flex items-center justify-center w-full h-10 bg-black text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
              onClick={() => {
                if (selectedProject && snapshots.length > 0) {
                  handleGenerateReport();
                }
              }}
              disabled={isBusy || snapshots.length <= 0}
            >
              {isGeneratingReport ? "Generating report…" : "Generate Report"}
            </button>
            {generateReportError && (
              <p className="text-ui-error font-normal font-ui text-[#9b3037] mt-2">{generateReportError}</p>
            )}
          </div>
        </div>
      )}

      {selectedSnapshot && selectedProject && (
        <SnapshotDetail
          key={`${selectedProject.id}:${selectedSnapshot.event_id}`}
          project={selectedProject}
          snapshot={selectedSnapshot}
          onClose={() => setSelectedSnapshot(null)}
          loadRangeStates={actions.loadRangeStates}
        />
      )}
    </>
  );
}
