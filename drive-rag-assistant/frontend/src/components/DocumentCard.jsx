import { CheckCircle2, FileText, Folder } from 'lucide-react';

export default function DocumentCard({ doc }) {
  const type = (doc.file_type || 'FILE').replace(/^\./, '').toUpperCase();
  return (
    <article className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-line bg-paper p-4 shadow-sm transition hover:border-sage-border">
      <div className="flex min-w-0 items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-beige text-forest"><FileText size={19}/></div>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold leading-snug text-bark">{doc.file_name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-bark-muted">
            <span className="inline-flex items-center gap-1"><Folder size={12}/>{doc.folder || 'Root'}</span><span>·</span><span>{type}</span>
            {doc.source && <><span>·</span><span>{doc.source === 'gdrive' ? 'Google Drive' : doc.source}</span></>}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-line/70 pt-2 text-xs">
        <span className="tabular-nums text-bark-muted">{doc.chunk_count} chunks</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-medium text-forest"><CheckCircle2 size={12}/>Indexed</span>
      </div>
    </article>
  );
}
