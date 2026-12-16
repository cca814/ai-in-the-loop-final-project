import { useState } from "react";
import type { ExportKind } from "../app/workspace-types";
import downloadIcon from "@/app/assets/download.svg";
import playIcon from "@/app/assets/play.svg";
import playIconDark from "@/app/assets/play_dark.svg";
import portableIcon from "@/app/assets/portable.svg";
import Image from "next/image";
import { useProjectContext } from "@/app/contexts/projectContext";
import { downloadSlide, generateSlide } from "@/app/api-client";
import { ReportError, errorMessages } from "@/app/workspace-errors";

interface PresentationProps {
  handleBack: () => void;
}

export default function Presentation({ handleBack }: PresentationProps) {
  const { project, setProject } = useProjectContext();
  const [automaticEffects, setAutomaticEffects] = useState(false);
  const [isGeneratingSlide, setIsGeneratingSlide] = useState(false);
  const [generateSlideError, setGenerateSlideError] = useState("");

  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const handleGenerateSlides = async () => {
    if (isGeneratingSlide) return;
    if (!project || !project.projectId) {
      setGenerateSlideError("Please choose a project first.");
      return;
    }
    setGenerateSlideError("");
    setIsGeneratingSlide(true);
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        slideUrl: null,
      };
    });
    try {
      await generateSlide(project.projectId);

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          slideUrl: `/slides/${encodeURIComponent(prev.projectId)}`,
        };
      });
    } catch (error) {
      setGenerateSlideError(
        error instanceof ReportError
          ? errorMessages[error.code]
          : "Generate slide is currently unavailable. Please try it later.",
      );
    } finally {
      setIsGeneratingSlide(false);
    }
  };

  const handleExportSlide = async (type: ExportKind) => {
    if (!project || !project.projectId) {
      setExportError("Please choose a project first.");
      return;
    }

    setExportError("");
    setIsExporting(true);
    try {
      const blob = await downloadSlide(project.projectId, type);

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `slides.${type}`;
      link.click();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setExportError(
        error instanceof ReportError ? errorMessages[error.code] : "Failed to export slides.",
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleOpenWebSlide = async () => {
    if (!project || !project.slideUrl) {
      return;
    }
    window.open(project.slideUrl);
  };

  return (
    <section className="px-8 mt-8 mb-8">
      <div className="flex justify-between">
        <div className="flex-col gap-6">
          <h2 className="text-page-title font-normal font-ui tracking-[-0.025em]">Presentation</h2>
          <p className="text-ui-description font-normal font-ui text-[#686c70]">
            Generate and export slides from the current report.
          </p>
        </div>
        <button
          className="px-3 py-2 text-ui-control font-semibold bg-white border border-stroke cursor-pointer"
          onClick={handleBack}
        >
          Back to report
        </button>
      </div>
      <div className="gap-7 mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,13fr)_minmax(0,7fr)]">
        {project?.slideUrl ? (
          <iframe
            src={project.slideUrl}
            className="aspect-video w-full bg-white border border-stroke"
          />
        ) : (
          <div className="aspect-video w-full bg-white border border-stroke flex flex-col items-center justify-center gap-1">
            <Image src={playIconDark} alt="" color="#000000" />
            <h2 className="text-ui-description font-bold">
              No slides generated yet
            </h2>
            <p className="text-ui-compact">
              Your presentation preview will appear here.
            </p>
          </div>
        )}
        <div className="self-start bg-white border border-stroke flex-1">
          <div className="p-5 border-b border-stroke">
            <h2 className="text-ui-section-title font-normal font-ui">Generation</h2>
            <p className="text-ui-compact font-normal font-ui text-[#6b6f73]">
              Create a new slide deck from the current report.
            </p>

            <div className="flex justify-between mt-4 pt-4 pb-1 border-t border-stroke">
              <div>
                <p className="text-ui-compact font-bold font-ui opacity-45">
                  Automatic effects
                </p>
                {/* <p className="text-ui-micro font-normal font-ui text-[#75797c]">
                  Add transitions and staged reveals
                </p> */}
                <p className="text-ui-micro font-normal font-ui text-[#9b3037]">
                  This option is not available now.
                </p>
              </div>
              <div className="relative inline-block w-9 h-5 shrink-0">
                <input
                  id="automaticEffectSwitch"
                  type="checkbox"
                  aria-label="Automatic effects"
                  checked={automaticEffects}
                  disabled
                  onChange={(e) => setAutomaticEffects(e.target.checked)}
                  className="peer appearance-none block w-9 h-5 bg-slate-100 rounded-full checked:bg-slate-800 cursor-not-allowed transition-colors duration-300"
                />
                <label
                  htmlFor="automaticEffectSwitch"
                  className="absolute top-0 left-0 w-5 h-5 bg-white rounded-full border border-slate-300 shadow-sm transition-transform duration-300 peer-checked:translate-x-4 peer-checked:border-slate-800 cursor-not-allowed"
                />
              </div>
            </div>
            <button
              className="w-full bg-[#292D2F] text-ui-control font-semibold text-white px-3 py-2.5 mt-2.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              onClick={handleGenerateSlides}
              disabled={isGeneratingSlide}
            >
              {isGeneratingSlide ? "Generating slides..." : "Generate slides"}
            </button>
            {generateSlideError && (
              <p className="text-ui-error font-normal font-ui text-[#9b3037] mt-1">
                {generateSlideError}
              </p>
            )}
          </div>
          <div className="p-5">
            <h2 className="text-ui-section-title font-normal font-ui">Play and export</h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                className="flex gap-2 justify-center items-center col-span-2 bg-[#292D2F] text-ui-control font-semibold text-white px-3 py-2.5 mt-2.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                disabled={isExporting || !project?.slideUrl || isGeneratingSlide}
                onClick={handleOpenWebSlide}
              >
                <Image src={playIcon} alt="" />
                <p>Open web preview</p>
              </button>
              <button
                className="p-2.5 flex gap-2 border border-stroke cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                disabled={isExporting || !project?.slideUrl}
                onClick={() => handleExportSlide("pptx")}
              >
                <Image src={downloadIcon} alt="" />
                <div className="text-left">
                  <p className="text-ui-control font-semibold">PowerPoint</p>
                  <p className="text-ui-micro font-normal">.pptx</p>
                </div>
              </button>
              <button
                className="p-2.5 flex gap-2 border border-stroke cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                disabled={isExporting || !project?.slideUrl}
                onClick={() => handleExportSlide("zip")}
              >
                <Image src={portableIcon} alt="" />
                <div className="text-left">
                  <p className="text-ui-control font-semibold">Portable</p>
                  <p className="text-ui-micro font-normal">.zip</p>
                </div>
              </button>
            </div>
            {exportError ? (
              <p className="text-ui-error font-normal font-ui text-[#9b3037] mt-1">
                {exportError}
              </p>
            ) : (
              <p className="text-ui-compact font-normal font-ui text-[#6b6f73] mt-2">
                Exports are available when the presentation has been generated.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
