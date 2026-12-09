import MarkdownEditor from './markdown-editor';

interface ReportEditorProps {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}

export default function ReportEditor({ value, onChange, disabled }: ReportEditorProps) {
  function handleDownload() {
    const url = URL.createObjectURL(new Blob([value], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'report.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="reports-card reports-editorCard" aria-labelledby="report-title">
      <div className="reports-sectionHeader">
        <h2 id="report-title">Report</h2>
        <button className="reports-secondary" disabled={!value.trim()} onClick={handleDownload}>Download Markdown</button>
      </div>
      <MarkdownEditor value={value} onChange={onChange} disabled={disabled} />
    </section>
  );
}
