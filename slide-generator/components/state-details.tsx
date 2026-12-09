'use client';

import { useRef, useState } from 'react';
import type { WorkspaceActions, WorkspaceSnapshot, WorkspaceState } from '../app/workspace-types';

type StateDetailsProps = {
  latest: WorkspaceState;
  snapshots: WorkspaceSnapshot[];
  loadRangeStates: WorkspaceActions['loadRangeStates'];
};

type StateDetailProps = {
  snapshot: WorkspaceSnapshot;
  latest: WorkspaceState;
  loadRangeStates: WorkspaceActions['loadRangeStates'];
};

function StateDetail({ snapshot, latest, loadRangeStates }: StateDetailProps) {
  // Reuse the latest State; fetch older content only when its details are opened.
  const initialState = snapshot.event_id === latest.event_id ? latest : null;
  const [state, setState] = useState<WorkspaceState | null>(initialState);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  async function loadState() {
    if (state || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setLoading(true);
    setFailed(false);

    try {
      const [result] = await loadRangeStates(latest.project_id, [snapshot]);
      const matchesSnapshot = result
        && result.project_id === latest.project_id
        && result.event_id === snapshot.event_id;

      if (!matchesSnapshot) {
        throw new Error('Mismatched State');
      }

      setState(result);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  return (
    <details
      className="reports-stateDetails"
      onToggle={event => {
        if (event.currentTarget.open) {
          void loadState();
        }
      }}
    >
      <summary>
        <time dateTime={snapshot.updated_at}>
          {new Date(snapshot.updated_at).toLocaleString('en-GB')}
        </time>
        <br />
        PR #{snapshot.pull_request.number}: {snapshot.pull_request.title}
      </summary>
      {loading && (
        <p className="reports-caption" role="status">Loading State…</p>
      )}
      {failed && (
        <div>
          <p className="reports-caption" role="alert">
            Could not load this State. Your report has not changed.
          </p>
          <button className="reports-secondary" onClick={() => void loadState()}>Retry</button>
        </div>
      )}
      {state && (
        <>
          <p className="reports-caption">Commit: {state.source_commit_sha}</p>
          <pre>{state.content}</pre>
        </>
      )}
    </details>
  );
}

export default function StateDetails({ latest, snapshots, loadRangeStates }: StateDetailsProps) {
  return (
    <details className="reports-details">
      <summary>
        Project details ({snapshots.length} State{snapshots.length === 1 ? '' : 's'})
      </summary>
      <p className="reports-caption">{latest.repository.full_name}</p>
      {snapshots.map(snapshot => (
        <StateDetail
          key={`${latest.project_id}:${snapshot.event_id}`}
          snapshot={snapshot}
          latest={latest}
          loadRangeStates={loadRangeStates}
        />
      ))}
    </details>
  );
}
