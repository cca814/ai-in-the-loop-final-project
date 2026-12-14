"use client";

import ReportWorkspace from "./workspace";
import {
  listProjects,
  listProjectStates,
  loadProjectState,
  loadRangeStates,
} from "../app/api-client.ts";
import type { WorkspaceActions } from "../app/workspace-types";

const actions: WorkspaceActions = {
  listProjects,
  loadState: loadProjectState,
  listStates: listProjectStates,
  loadRangeStates,
};

export default function ConnectedWorkspace() {
  return <ReportWorkspace actions={actions} />;
}
