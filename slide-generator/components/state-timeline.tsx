'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import type { WorkspaceSnapshot } from '../app/workspace-types';

type StateTimelineProps = {
  snapshots: WorkspaceSnapshot[];
  start: number;
  disabled: boolean;
  onChange: (start: number) => void;
};

function getThumbSize(input: HTMLInputElement) {
  // Use the CSS thumb size so pointer positions and the visible track stay aligned.
  return parseFloat(getComputedStyle(input).getPropertyValue('--timeline-thumb-size'));
}

export default function StateTimeline({
  snapshots,
  start,
  disabled,
  onChange,
}: StateTimelineProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);

  const lastIndex = snapshots.length - 1;
  const firstSnapshot = snapshots[start];
  const latestSnapshot = snapshots[lastIndex];
  const hoveredSnapshot = hoveredIndex === null ? null : snapshots[hoveredIndex];
  const selectedCount = snapshots.length - start;
  const canvasStyle = { '--timeline-steps': lastIndex } as CSSProperties;
  const descriptionIds = hoveredSnapshot
    ? 'state-period state-period-hint state-tooltip'
    : 'state-period state-period-hint';

  function getPositionPercent(index: number) {
    return lastIndex > 0 ? 100 * index / lastIndex : 100;
  }

  // Open long timelines at the latest end when a project's history is loaded.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (viewport) {
      viewport.scrollLeft = viewport.scrollWidth;
    }
  }, [snapshots]);

  function selectStart(index: number) {
    onChange(index);
    setHoveredIndex(index);

    const input = sliderRef.current;
    const viewport = viewportRef.current;
    if (!input || !viewport) {
      return;
    }

    const thumbSize = getThumbSize(input);
    const trackWidth = input.clientWidth - thumbSize;
    const selectedPosition = thumbSize / 2 + trackWidth * getPositionPercent(index) / 100;
    const visibleStart = viewport.scrollLeft + thumbSize;
    const visibleEnd = viewport.scrollLeft + viewport.clientWidth - thumbSize;

    // Scroll keyboard selections into view; leave an already visible handle in place.
    if (selectedPosition < visibleStart) {
      viewport.scrollLeft = selectedPosition - thumbSize;
    } else if (selectedPosition > visibleEnd) {
      viewport.scrollLeft = selectedPosition - viewport.clientWidth + thumbSize;
    }
  }

  function showHoveredSnapshot(event: PointerEvent<HTMLDivElement>) {
    const input = sliderRef.current;
    if (!input) {
      return;
    }

    const thumbSize = getThumbSize(input);
    const bounds = input.getBoundingClientRect();
    const trackWidth = Math.max(1, bounds.width - thumbSize);
    const pointerPosition = event.clientX - bounds.left - thumbSize / 2;
    const ratio = Math.max(0, Math.min(1, pointerPosition / trackWidth));
    setHoveredIndex(Math.round(ratio * lastIndex));
  }

  return (
    <div className="reports-timeline">
      <label className="reports-label" htmlFor="state-start">Report period</label>
      <div className="reports-timelineControl" onPointerLeave={() => setHoveredIndex(null)}>
        {hoveredSnapshot && (
          <div className="reports-timelineTooltip" id="state-tooltip" role="tooltip">
            <time dateTime={hoveredSnapshot.updated_at}>
              {new Date(hoveredSnapshot.updated_at).toLocaleString('en-GB')}
            </time>
            <span>
              PR #{hoveredSnapshot.pull_request.number}: {hoveredSnapshot.pull_request.title}
            </span>
          </div>
        )}
        <div className="reports-timelineScroll" ref={viewportRef}>
          <div style={canvasStyle} className="reports-timelineCanvas">
            <div className="reports-timelineRange" onPointerMove={showHoveredSnapshot}>
              <div className="reports-timelineTrack" aria-hidden="true">
                <span style={{ width: `${100 - getPositionPercent(start)}%` }} />
              </div>
              <div className="reports-timelineNodes" aria-hidden="true">
                {snapshots.map((snapshot, index) => {
                  const className = index >= start
                    ? 'reports-timelineNode reports-timelineNodeSelected'
                    : 'reports-timelineNode';

                  return (
                    <span
                      key={snapshot.event_id}
                      className={className}
                      style={{ left: `${getPositionPercent(index)}%` }}
                    />
                  );
                })}
              </div>
              <span className="reports-timelineLatest" aria-hidden="true" />
              <input
                ref={sliderRef}
                id="state-start"
                type="range"
                min={0}
                max={Math.max(1, lastIndex)}
                step={1}
                value={lastIndex === 0 ? 1 : start}
                disabled={disabled || lastIndex === 0}
                aria-valuetext={`Start: PR #${firstSnapshot.pull_request.number}, ${firstSnapshot.updated_at}`}
                aria-describedby={descriptionIds}
                onFocus={() => setHoveredIndex(start)}
                onBlur={() => setHoveredIndex(null)}
                onChange={event => selectStart(Number(event.target.value))}
              />
            </div>
            <div className="reports-timelineEnds">
              <span>Earliest</span>
              <span>Latest (fixed)</span>
            </div>
          </div>
        </div>
      </div>
      <p id="state-period-hint" className="reports-caption">
        Drag the start left to include earlier States. Scroll to view more versions.
      </p>
      <p id="state-period" className="reports-caption">
        From PR #{firstSnapshot.pull_request.number} · {new Date(firstSnapshot.updated_at).toLocaleDateString('en-GB')}
        <br />
        To PR #{latestSnapshot.pull_request.number} · {new Date(latestSnapshot.updated_at).toLocaleDateString('en-GB')} (latest loaded)
        <br />
        {selectedCount} State{selectedCount === 1 ? '' : 's'} included
      </p>
    </div>
  );
}
