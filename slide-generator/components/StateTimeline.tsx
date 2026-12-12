"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import type { WorkspaceSnapshot } from "../app/workspace-types";

type StateTimelineProps = {
  snapshots: WorkspaceSnapshot[];
  start: number;
  disabled: boolean;
  onChange: (start: number) => void;
};

function getThumbSize(input: HTMLInputElement) {
  // Use the CSS thumb size so pointer positions and the visible track stay aligned.
  return parseFloat(
    getComputedStyle(input).getPropertyValue("--timeline-thumb-size"),
  );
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
  const hoveredSnapshot =
    hoveredIndex === null ? null : snapshots[hoveredIndex];
  const canvasStyle = { "--timeline-steps": lastIndex } as CSSProperties;
  const descriptionIds = hoveredSnapshot
    ? "state-period state-period-hint state-tooltip"
    : "state-period state-period-hint";

  function getPositionPercent(index: number) {
    return lastIndex > 0 ? (100 * index) / lastIndex : 100;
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
    const selectedPosition =
      thumbSize / 2 + (trackWidth * getPositionPercent(index)) / 100;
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
    <div className="my-5 font-ui [--timeline-thumb-size:20px] [--timeline-node-gap:24px] [--timeline-track-height:6px] [--timeline-control-height:32px]">
      <label className="mb-[9px] block text-ui-section-title font-semibold" htmlFor="state-start">
        Report period
      </label>
      <div
        className="relative"
        onPointerLeave={() => setHoveredIndex(null)}
      >
        {hoveredSnapshot && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-[calc(100%+8px)] z-[3] rounded-[7px] border border-[#b9c9d9] bg-white px-3 py-2.5 text-ui-description [overflow-wrap:anywhere] shadow-[0_3px_10px_#18263720]"
            id="state-tooltip"
            role="tooltip"
          >
            <time className="block" dateTime={hoveredSnapshot.updated_at}>
              {new Date(hoveredSnapshot.updated_at).toLocaleString("en-GB")}
            </time>
            <span className="block">
              PR #{hoveredSnapshot.pull_request.number}:{" "}
              {hoveredSnapshot.pull_request.title}
            </span>
          </div>
        )}
        <div className="overflow-x-auto px-[3px] py-[5px]" ref={viewportRef}>
          <div
            style={canvasStyle}
            className="min-w-[calc(var(--timeline-steps)*var(--timeline-node-gap)+var(--timeline-thumb-size))]"
          >
            <div
              className="relative h-[var(--timeline-control-height)]"
              onPointerMove={showHoveredSnapshot}
            >
              <div
                className="absolute inset-x-[calc(var(--timeline-thumb-size)/2)] top-[calc((var(--timeline-control-height)-var(--timeline-track-height))/2)] h-[var(--timeline-track-height)] overflow-hidden rounded-[3px] bg-[#dde3eb]"
                aria-hidden="true"
              >
                <span
                  className="absolute right-0 h-full bg-[#234e7b]"
                  style={{ width: `${100 - getPositionPercent(start)}%` }}
                />
              </div>
              <div
                className="absolute inset-x-[calc(var(--timeline-thumb-size)/2)] top-1/2"
                aria-hidden="true"
              >
                {snapshots.map((snapshot, index) => {
                  const className =
                    index >= start
                      ? "border-[#234e7b] bg-[#234e7b]"
                      : "border-[#a3b0c0] bg-white";

                  return (
                    <span
                      key={snapshot.event_id}
                      className={`absolute box-border size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${className}`}
                      style={{ left: `${getPositionPercent(index)}%` }}
                    />
                  );
                })}
              </div>
              <span
                className="absolute right-[calc((var(--timeline-thumb-size)-12px)/2)] top-1/2 size-3 -translate-y-1/2 rounded-[2px] bg-[#234e7b]"
                aria-hidden="true"
              />
              <input
                className={[
                  "relative z-[1] m-0 h-[var(--timeline-control-height)] w-full cursor-ew-resize appearance-none bg-transparent p-0 disabled:cursor-default",
                  "focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#8ab8eb]",
                  "[&::-webkit-slider-runnable-track]:h-[var(--timeline-track-height)] [&::-webkit-slider-runnable-track]:bg-transparent",
                  "[&::-webkit-slider-thumb]:mt-[calc((var(--timeline-track-height)-var(--timeline-thumb-size))/2)] [&::-webkit-slider-thumb]:size-[var(--timeline-thumb-size)] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[#234e7b] [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_#234e7b]",
                  "[&::-moz-range-track]:h-[var(--timeline-track-height)] [&::-moz-range-track]:bg-transparent",
                  "[&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:size-[var(--timeline-thumb-size)] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#234e7b] [&::-moz-range-thumb]:shadow-[0_0_0_1px_#234e7b]",
                ].join(" ")}
                ref={sliderRef}
                id="state-start"
                type="range"
                min={0}
                max={Math.max(1, lastIndex)}
                step={1}
                value={lastIndex === 0 ? 1 : start}
                disabled={disabled || lastIndex === 0}
                aria-describedby={descriptionIds}
                onFocus={() => setHoveredIndex(start)}
                onBlur={() => setHoveredIndex(null)}
                onChange={(event) => selectStart(Number(event.target.value))}
              />
            </div>
            <div className="flex justify-between text-ui-control text-[#64758a]">
              <span>Earliest</span>
              <span>Latest (fixed)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
