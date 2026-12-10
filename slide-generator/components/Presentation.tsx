import { useState } from "react";
import type { ExportKind } from "../app/workspace-types";
import downloadIcon from "@/app/assets/download.svg";
import playIcon from "@/app/assets/play.svg";
import portableIcon from "@/app/assets/portable.svg";
import Image from "next/image";

interface PresentationProps {
  handleBack: () => void;
}

// Temporary helper that emulates an API call delay.
const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

export default function Presentation({ handleBack }: PresentationProps) {
  const [automaticEffects, setAutomaticEffects] = useState(false);
  const [isGeneratingSlide, setIsGeneratingSlide] = useState(false);
  const [generateSlideError, setGenerateSlideError] = useState("");

  const [isExportingPptx, setIsExportingPptx] = useState(false);
  const [exportPptxError, setExportPptxError] = useState("");
  const [isExportingPortable, setIsExportingPortable] = useState(false);
  const [exportPortableError, setExportPortableError] = useState("");

  const [slideUrl, setSlideUrl] = useState("");

  const handleGenerateSlides = async () => {
    setIsGeneratingSlide(true);
    await sleep(5000);
    setGenerateSlideError(
      "Generate slide is currently unavailable. Please try it later.",
    );
    setIsGeneratingSlide(false);
  };

  const handleExportSlide = async (type: ExportKind) => {
    if (type === "pptx") {
      setExportPptxError("");
      setExportPortableError("");
      setIsExportingPptx(true);
      await sleep(5000);
      setExportPptxError("Export service is currently unavailable.");
      setIsExportingPptx(false);
    } else if (type === "portable") {
      setExportPptxError("");
      setExportPortableError("");
      setIsExportingPortable(true);
      await sleep(5000);
      setExportPortableError("Export service is currently unavailable.");
      setIsExportingPortable(false);
    }
  };

  const handleOpenWebSlide = async () => {
    if (slideUrl.length <= 0) {
      return;
    }
    window.open(slideUrl);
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
        <div className="aspect-video w-full bg-white border border-stroke">
          Slide Placeholder
        </div>
        <div className="self-start bg-white border border-stroke flex-1">
          <div className="p-5 border-b border-stroke">
            <h2 className="text-ui-section-title font-normal font-ui">Generation</h2>
            <p className="text-ui-compact font-normal font-ui text-[#6b6f73]">
              Create a new slide deck from the current report.
            </p>

            <div className="flex justify-between mt-4 pt-4 pb-1 border-t border-stroke">
              <div>
                <p className="text-ui-compact font-bold font-ui">
                  Automatic effects
                </p>
                <p className="text-ui-micro font-normal font-ui text-[#75797c]">
                  Add transitions and staged reveals
                </p>
              </div>
              <div className="relative inline-block w-9 h-5 shrink-0">
                <input
                  id="automaticEffectSwitch"
                  type="checkbox"
                  aria-label="Automatic effects"
                  checked={automaticEffects}
                  onChange={(e) => setAutomaticEffects(e.target.checked)}
                  className="peer appearance-none block w-9 h-5 bg-slate-100 rounded-full checked:bg-slate-800 cursor-pointer transition-colors duration-300"
                />
                <label
                  htmlFor="automaticEffectSwitch"
                  className="absolute top-0 left-0 w-5 h-5 bg-white rounded-full border border-slate-300 shadow-sm transition-transform duration-300 peer-checked:translate-x-4 peer-checked:border-slate-800 cursor-pointer"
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
                disabled={isExportingPortable || isExportingPptx || !slideUrl}
                onClick={handleOpenWebSlide}
              >
                <Image src={playIcon} alt="" />
                <p>Open web preview</p>
              </button>
              <button
                className="p-2.5 flex gap-2 border border-stroke cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                disabled={isExportingPortable || isExportingPptx || !slideUrl}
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
                disabled={isExportingPortable || isExportingPptx || !slideUrl}
                onClick={() => handleExportSlide("portable")}
              >
                <Image src={portableIcon} alt="" />
                <div className="text-left">
                  <p className="text-ui-control font-semibold">Portable</p>
                  <p className="text-ui-micro font-normal">.zip</p>
                </div>
              </button>
            </div>
            {exportPortableError || exportPptxError ? (
              <p className="text-ui-error font-normal font-ui text-[#9b3037] mt-1">
                {exportPortableError || exportPptxError}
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
