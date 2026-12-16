import Image from "next/image";
import MarkdownEditor from "./markdown-editor";
import alertIcon from "@/app/assets/alert.svg";
import downloadIcon from "@/app/assets/download.svg";
import { useProjectContext } from "@/app/contexts/projectContext";
import { useState } from "react";
import { updateReport } from "@/app/api-client";
import { ReportError, errorMessages } from "@/app/workspace-errors";

interface ReportEditorProps {
  report: string | null;
  onReportChange: (report: string) => void;
  onContinueToPresentation: () => void;
}

export default function ReportEditor({
  report,
  onReportChange,
  onContinueToPresentation,
}: ReportEditorProps) {
  const { project, setProject } = useProjectContext();
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [downloadReportError, setDownloadReportError] = useState("");
  const [isSavingReport, setIsSavingReport] = useState(false);
  const [saveReportError, setSaveReportError] = useState("");

  function handleDownload() {
    setDownloadReportError("");
    setSaveReportError("");
    if (!report) return;
    try {
      setIsDownloadingReport(true);
      const url = URL.createObjectURL(
        new Blob([report], { type: "text/markdown;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "report.md";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setDownloadReportError(
        error instanceof Error
          ? error.message
          : "Fail to download the report, please try again.",
      );
    } finally {
      setIsDownloadingReport(false);
    }
  }

  const handleContinue = async () => {
    setDownloadReportError("");
    setSaveReportError("");
    if (!report || !report.trim() || !project) {
      setSaveReportError("Report or Project could not be empty.");
      return;
    }
    try {
      setIsSavingReport(true);
      if (report !== project.report) {
        await updateReport(project.projectId, report);

        setProject((prev) =>
          prev?.projectId === project.projectId ? { ...prev, report, slideUrl: null } : prev,
        );
      }
      onContinueToPresentation();
    } catch (error) {
      setSaveReportError(
        error instanceof ReportError
          ? errorMessages[error.code]
          : "Fail to save report, please try again.",
      );
    } finally {
      setIsSavingReport(false);
    }
  };

  return (
    <section className="px-8">
      <div className="mt-8">
        <h2 className="text-page-title font-normal font-ui tracking-[-0.025em] max-[680px]:text-[22px] max-[680px]:leading-[26.4px]">Project progress report</h2>
        <p className="text-ui-description font-normal font-ui text-[#686c70] mt-2">
          Edit the draft, then continue to presentation.
        </p>
      </div>
      {report !== null ? (
        <>
          <p className="text-ui-compact font-normal font-ui text-[#5c6064] flex items-center gap-2 w-full px-3 py-2.5 bg-white border border-stroke my-6">
            <Image src={alertIcon} alt="" />
            This draft is not saved online. Download a copy before refreshing or
            leaving this page.
          </p>
          <MarkdownEditor value={report} onChange={onReportChange} />
          <div className="flex items-center justify-between mb-4 py-4">
            <div>
              <button
                className="text-ui-control font-semibold flex gap-2 px-3 py-2 items-center justify-center cursor-pointer bg-white border border-stroke disabled:opacity-45 disabled:cursor-not-allowed"
                disabled={!report || isDownloadingReport || isSavingReport}
                onClick={handleDownload}
              >
                <Image src={downloadIcon} alt="" />
                Download Markdown
              </button>
              {downloadReportError && (
                <p
                  className="text-ui-error font-normal font-ui text-[#9b3037] mt-2"
                  role="alert"
                >
                  {downloadReportError}
                </p>
              )}
            </div>
            <div>
              <button
                className="text-ui-control font-semibold text-white cursor-pointer px-3 py-2 bg-[#292D2F] disabled:opacity-45 disabled:cursor-not-allowed"
                onClick={handleContinue}
                disabled={isSavingReport || isDownloadingReport || !report}
              >
                Continue to presentation
              </button>
              {saveReportError && (
                <p
                  className="text-ui-error font-normal font-ui text-[#9b3037] mt-2"
                  role="alert"
                >
                  {saveReportError}
                </p>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="h-130 w-full p-22 bg-white border border-stroke  my-6">
          <h2 className="text-display-title font-medium font-editorial tracking-[-0.025em] max-[680px]:text-[27px] max-[680px]:leading-[31.05px] text-[#202224] mb-3">No report currently</h2>
          <p className="text-ui-description font-normal font-ui text-[#686c70] mb-8">
            Choose a project, Set the report range, and Generate the report
          </p>
          <div className="text-ui-description font-normal font-ui text-black flex gap-10 items-center justify-start border-y border-stroke h-15 px-2 max-w-150">
            <p>1</p>
            <p>Choose and load a project</p>
          </div>
          <div className="text-ui-description font-normal font-ui text-black flex gap-10 items-center justify-start h-15 px-2 max-w-150">
            <p>2</p>
            <p>Set the report range</p>
          </div>
          <div className="text-ui-description font-normal font-ui text-black flex gap-10 items-center justify-start border-y border-stroke h-15 px-2 max-w-150">
            <p>3</p>
            <p>Generate the report</p>
          </div>
        </div>
      )}
    </section>
  );
}
