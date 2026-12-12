import {
  WorkspaceActions,
  WorkspaceProject,
  WorkspaceSnapshot,
} from "@/app/workspace-types";
import { ProjectState } from "@/lib/project-state";
import { useEffect, useState } from "react";

interface SnapshotDetailProps {
  project: WorkspaceProject;
  snapshot: WorkspaceSnapshot;
  onClose: () => void;
  loadRangeStates: WorkspaceActions["loadRangeStates"];
}

export default function SnapshotDetail({
  project,
  snapshot,
  onClose,
  loadRangeStates,
}: SnapshotDetailProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [projectState, setProjectState] = useState<ProjectState | null>(null);

  useEffect(() => {
    let ignore = false;

    async function loadSnapshotDetail() {
      try {
        const [result] = await loadRangeStates(project.id, [snapshot]);
        if (ignore) return;

        const matchesSnapshot =
          result &&
          result.project_id === project.id &&
          result.event_id === snapshot.event_id;

        if (!matchesSnapshot) {
          throw new Error("Mismatched State");
        }

        setProjectState(result);
      } catch (error) {
        if (!ignore) console.error(error);
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }

    void loadSnapshotDetail();
    return () => {
      ignore = true;
    };
  }, [snapshot, project.id, loadRangeStates]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  return (
    <div className="flex items-center justify-center bg-[#1D1F2075] w-full h-full absolute inset-0 overflow-hidden z-10 p-5">
      <div className="max-w-180 bg-white border border-stroke">
        <div className="px-6 py-5.5 border-b border-stroke">
          <p className="text-ui-micro font-normal font-ui tracking-[0.1em] text-[#777b7e]">PROJECT STATE</p>
          <h1 className="text-dialog-title font-medium font-editorial">
            PR #{snapshot.pull_request.number}
          </h1>
        </div>
        <div className="grid grid-cols-3 border-b border-stroke">
          <div className="border-r border-stroke px-6 py-4">
            <p className="text-ui-micro font-normal font-ui text-[#777b7e] mb-1">Repository</p>
            <p className="text-ui-compact font-semibold font-mono">{project.name}</p>
          </div>
          <div className="border-r border-stroke px-6 py-4">
            <p className="text-ui-micro font-normal font-ui text-[#777b7e]">Updated</p>
            <p className="text-ui-compact font-semibold font-mono mb-1">
              {snapshot.updated_at.slice(0, 16).replace("T", " ")}
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-ui-micro font-normal font-ui text-[#777b7e]">Commit</p>
            <p className="text-ui-compact font-semibold font-mono mb-1">
              {snapshot.source_commit_sha.slice(0, 7)}
            </p>
          </div>
        </div>
        <div className="pb-5 border-b border-stroke">
          <div className="px-6 py-5">
            <p className="text-ui-micro font-normal font-ui text-[#777b7e]">Pull request title</p>
            <p className="text-ui-description font-semibold font-ui">
              {snapshot.pull_request.title}
            </p>
          </div>
          {isLoading ? (
            <div className="flex items-center justify-center text-ui-compact font-normal font-ui text-[#6f7376]">
              Loading Project State Details...
            </div>
          ) : (
            <div className="px-6">
              <div className="border border-stroke">
                <div className="flex items-center justify-between p-3 border-b border-stroke">
                  <p className="text-ui-micro font-normal font-ui text-[#777b7e]">Raw state</p>
                  <p className="text-ui-micro font-normal font-ui text-[#777b7e]">Read only</p>
                </div>
                <pre className="whitespace-pre-wrap wrap-break-words max-h-75 overflow-auto p-4 bg-[#F5F5F3]">
                  {projectState?.content}
                </pre>
              </div>
            </div>
          )}
        </div>
        <div className="px-6 py-4 flex justify-end">
          <button
            className="text-ui-compact font-normal font-ui text-[#6f7376] px-4 py-2 border border-stroke cursor-pointer"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
