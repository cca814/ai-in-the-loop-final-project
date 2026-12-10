"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "./markdown-editor.css";
import editIcon from "@/app/assets/edit.svg";
import previewIcon from "@/app/assets/preview.svg";
import splitIcon from "@/app/assets/split.svg";
import Image from "next/image";

type Mode = "edit" | "preview" | "split";

export default function MarkdownEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("edit");
  const editorRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const scrollRatio = useRef(0);
  const expectedScroll = useRef(new WeakMap<HTMLElement, number>());

  function setScroll(element: HTMLElement | null, ratio: number) {
    if (!element) return;
    element.scrollTop =
      ratio * Math.max(0, element.scrollHeight - element.clientHeight);
    // Scroll events are asynchronous; ignore the event caused by this update
    // so rounding differences cannot send the two panes into a feedback loop.
    expectedScroll.current.set(element, element.scrollTop);
  }

  function syncScroll(source: HTMLElement, target: HTMLElement | null) {
    const expected = expectedScroll.current.get(source);
    expectedScroll.current.delete(source);
    if (expected !== undefined && Math.abs(source.scrollTop - expected) < 1)
      return;
    const range = source.scrollHeight - source.clientHeight;
    // A short pane cannot represent the other pane's position. Leave its
    // counterpart alone rather than unexpectedly jumping back to the top.
    if (range <= 0) return;
    const ratio = Math.max(0, Math.min(1, source.scrollTop / range));
    scrollRatio.current = ratio;
    if (mode === "split") setScroll(target, ratio);
  }

  useLayoutEffect(() => {
    setScroll(editorRef.current, scrollRatio.current);
    setScroll(previewRef.current, scrollRatio.current);
  }, [mode]);

  return (
    <div className="bg-white border border-stroke">
      <div
        className="p-2 flex items-center justify-between border-b border-stroke"
        role="group"
        aria-label="Markdown display mode"
      >
        <div className="flex">
          {(
            [
              ["edit", "Edit", editIcon],
              ["preview", "Preview", previewIcon],
              ["split", "Split", splitIcon],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className="text-ui-compact font-normal font-ui text-[#5c6064] flex items-center justify-center gap-2 px-3 py-2 border border-transparent cursor-pointer aria-pressed:bg-[#F3F3F1] aria-pressed:border-stroke"
            >
              <Image src={icon} alt="" />
              {label}
            </button>
          ))}
        </div>
        <p className="text-ui-caption font-normal font-ui max-[680px]:hidden text-[#7a7e82] mr-3">
          {value.length} characters
        </p>
      </div>
      <div className={mode === "split" ? "grid grid-cols-2" : ""}>
        {mode !== "preview" && (
          <div
            className="p-7 max-h-130 overflow-y-auto"
            ref={editorRef}
            onScroll={(event) => {
              syncScroll(event.currentTarget, previewRef.current);
            }}
          >
            <textarea
              id="report-markdown"
              className="block w-full field-sizing-content resize-none outline-0"
              value={value}
              onChange={(event) => onChange(event.target.value)}
              placeholder="Generate a report or paste Markdown here to edit it."
              spellCheck={false}
            />
          </div>
        )}
        {mode !== "edit" && (
          <div
            ref={previewRef}
            role="region"
            tabIndex={0}
            onScroll={(event) => {
              syncScroll(event.currentTarget, editorRef.current);
            }}
            className={
              mode === "split"
                ? "p-7 max-h-130 overflow-y-auto border-t border-stroke min-[681px]:border-t-0 min-[681px]:border-l"
                : "p-7 max-h-130 overflow-y-auto"
            }
          >
            <Markdown
              remarkPlugins={[remarkGfm]}
              skipHtml
              components={{
                h1: ({ children }) => (
                  <h1 className="text-display-title font-medium font-editorial tracking-[-0.025em] max-[680px]:text-[27px] max-[680px]:leading-[31.05px] text-[#202224] mt-8 mb-6 first:mt-0">
                    {children}
                  </h1>
                ),
                h2: ({ children }) => (
                  <h2 className="text-prose-heading font-semibold font-ui text-[#202224] mt-6 mb-3 first:mt-0">
                    {children}
                  </h2>
                ),
                h3: ({ children }) => (
                  <h3 className="text-prose-heading font-semibold font-ui text-[#202224] mt-5 mb-3 first:mt-0">
                    {children}
                  </h3>
                ),
                h4: ({ children }) => (
                  <h4 className="text-prose-heading font-semibold font-ui text-[#202224] mt-5 mb-3 first:mt-0">
                    {children}
                  </h4>
                ),
                h5: ({ children }) => (
                  <h5 className="text-prose-heading font-semibold font-ui text-[#202224] mt-5 mb-3 first:mt-0">
                    {children}
                  </h5>
                ),
                h6: ({ children }) => (
                  <h6 className="text-prose-heading font-semibold font-ui text-[#202224] mt-5 mb-3 first:mt-0">
                    {children}
                  </h6>
                ),
                p: ({ children }) => (
                  <p className="text-prose-body font-normal font-editorial text-[#323538] my-3 wrap-break-word">
                    {children}
                  </p>
                ),
                ul: ({ children, className }) => (
                  <ul
                    className={`text-prose-body font-normal font-editorial text-[#323538] my-3 pl-6 ${className === "contains-task-list" ? "list-none" : "list-disc"}`}
                  >
                    {children}
                  </ul>
                ),
                ol: ({ children, start }) => (
                  <ol
                    start={start}
                    className="text-prose-body font-normal font-editorial text-[#323538] my-3 list-decimal pl-6"
                  >
                    {children}
                  </ol>
                ),
                li: ({ children }) => <li className="my-1">{children}</li>,
                input: ({ checked, type, disabled }) => (
                  <input
                    type={type}
                    checked={checked}
                    disabled={disabled}
                    readOnly
                    className="mr-2"
                  />
                ),
                blockquote: ({ children }) => (
                  <blockquote className="text-prose-body font-normal font-editorial text-[#50565a] my-5 border-l-2 border-stroke pl-4 [&_p]:text-inherit">
                    {children}
                  </blockquote>
                ),
                table: ({ children }) => (
                  <div className="my-5 overflow-x-auto">
                    <table className="w-full border-collapse">{children}</table>
                  </div>
                ),
                th: ({ children, style }) => (
                  <th
                    style={style}
                    className="text-ui-tight font-bold font-ui text-[#323538] border border-stroke bg-[#F3F3F1] px-3 py-2 text-left"
                  >
                    {children}
                  </th>
                ),
                td: ({ children, style }) => (
                  <td
                    style={style}
                    className="text-ui-tight font-normal font-ui text-[#323538] border border-stroke px-3 py-2"
                  >
                    {children}
                  </td>
                ),
                pre: ({ children }) => (
                  <pre className="text-code-block font-normal font-code text-[#34383b] my-4 overflow-x-auto bg-[#F3F3F1] p-4 [&_code]:bg-transparent [&_code]:p-0">
                    {children}
                  </pre>
                ),
                code: ({ children, className }) => (
                  <code
                    className={`font-code rounded bg-[#F3F3F1] px-1 ${className ?? ""}`}
                  >
                    {children}
                  </code>
                ),
                hr: () => <hr className="my-6 border-stroke" />,
                a: ({ children, href, title }) => (
                  <a
                    href={href}
                    title={title}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    {children}
                  </a>
                ),
              }}
            >
              {value}
            </Markdown>
          </div>
        )}
      </div>
    </div>
  );
}
