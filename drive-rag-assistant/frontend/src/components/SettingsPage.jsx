import { Server, Database, FolderOpen } from 'lucide-react';

export default function SettingsPage({ stats, status }) {
  return <main className="min-w-0 flex-1 overflow-y-auto px-4 py-7 sm:px-6 lg:px-9"><div className="mx-auto max-w-3xl space-y-6">
    <header><h2 className="font-serif text-3xl font-semibold text-bark">Settings</h2><p className="mt-1 text-sm text-bark-muted">Local application and index information.</p></header>
    <section className="space-y-4 rounded-2xl border border-line bg-paper p-5 shadow-sm"><h3 className="flex items-center gap-2 text-sm font-semibold text-bark"><Server size={16} className="text-forest"/>Backend connection</h3><p className="text-sm text-bark-muted">FastAPI status: <strong className="text-bark">{status==='online'?'Connected':status==='checking'?'Checking':'Unavailable'}</strong></p><p className="text-xs text-bark-soft">The frontend uses the local FastAPI server on port 8000.</p></section>
    <section className="space-y-4 rounded-2xl border border-line bg-paper p-5 shadow-sm"><h3 className="flex items-center gap-2 text-sm font-semibold text-bark"><Database size={16} className="text-forest"/>Local document index</h3><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-beige/70 p-3"><p className="text-xs text-bark-muted">Documents</p><p className="mt-1 text-xl font-semibold text-bark">{stats?.indexed_documents ?? '—'}</p></div><div className="rounded-xl bg-beige/70 p-3"><p className="text-xs text-bark-muted">Folders</p><p className="mt-1 text-xl font-semibold text-bark">{stats?.indexed_folders ?? '—'}</p></div></div></section>
    <section className="rounded-2xl border border-line bg-beige/60 p-5"><h3 className="flex items-center gap-2 text-sm font-semibold text-bark"><FolderOpen size={16}/>Index exclusions</h3><p className="mt-2 text-xs text-bark-muted">Restricted and Archive folders are excluded from Google Drive indexing according to the backend configuration.</p></section>
  </div></main>;
}
