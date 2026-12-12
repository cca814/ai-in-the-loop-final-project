import Image from "next/image";
import MarkdownEditor from "./markdown-editor";
import alertIcon from "@/app/assets/alert.svg";
import downloadIcon from "@/app/assets/download.svg";

interface ReportEditorProps {
  report: string;
  onChange: (value: string) => void;
  handleContinue: () => void;
}

export default function ReportEditor({
  report,
  onChange,
  handleContinue,
}: ReportEditorProps) {
  function handleDownload() {
    const url = URL.createObjectURL(
      new Blob([report], { type: "text/markdown;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "report.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="px-8">
      <div className="mt-8">
        <h2 className="text-page-title font-normal font-ui tracking-[-0.025em] max-[680px]:text-[22px] max-[680px]:leading-[26.4px]">Project progress report</h2>
        <p className="text-ui-description font-normal font-ui text-[#686c70] mt-2">
          Edit the draft, then continue to presentation.
        </p>
      </div>
      {report.length > 0 ? (
        <>
          <p className="text-ui-compact font-normal font-ui text-[#5c6064] flex items-center gap-2 w-full px-3 py-2.5 bg-white border border-stroke my-6">
            <Image src={alertIcon} alt="" />
            This draft is not saved online. Download a copy before refreshing or
            leaving this page.
          </p>
          <MarkdownEditor value={report} onChange={onChange} />
          <div className="flex items-center justify-between mb-4 py-4">
            <button
              className="text-ui-control font-semibold flex gap-2 px-3 py-2 items-center justify-center cursor-pointer bg-white border border-stroke"
              disabled={!report.trim()}
              onClick={handleDownload}
            >
              <Image src={downloadIcon} alt="" />
              Download Markdown
            </button>
            <button
              className="text-ui-control font-semibold text-white cursor-pointer px-3 py-2 bg-[#292D2F]"
              onClick={handleContinue}
            >
              Continue to presentation
            </button>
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
