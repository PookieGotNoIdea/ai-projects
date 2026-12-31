import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, RefreshCw, Search, FolderOpen, Files } from 'lucide-react';
import { getDocuments, syncDrive } from '../api';
import DocumentCard from './DocumentCard';

export default function KnowledgeBasePage({ onStatus }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try {
      const result = await getDocuments();
      setDocuments(Array.isArray(result) ? result : result.documents || []);
      onStatus?.('online');
    } catch (err) {
      setError(err.message); onStatus?.('offline');
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const folders = useMemo(() => [...new Set(documents.map(d => d.folder).filter(Boolean))].sort(), [documents]);
  const filtered = useMemo(() => documents.filter(d =>
    (!folder || d.folder === folder) &&
    (!query || `${d.file_name} ${d.folder || ''} ${d.file_type || ''}`.toLowerCase().includes(query.toLowerCase()))
  ), [documents, folder, query]);

  const handleSync = async () => {
    if (!window.confirm('Run a Google Drive sync? This will update the local document index.')) return;
    setSyncing(true); setNotice(''); setError('');
    try {
      const result = await syncDrive();
      setNotice(`Sync finished: ${result.indexed?.length || 0} indexed, ${result.unchanged?.length || 0} unchanged, ${result.skipped?.length || 0} skipped, ${result.removed?.length || 0} removed.`);
      await load();
    } catch (err) { setError(err.message); }
    finally { setSyncing(false); }
  };

  return (
    <main className="min-w-0 flex-1 overflow-y-auto px-4 py-7 sm:px-6 lg:px-9">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><h2 className="font-serif text-3xl font-semibold text-bark">Knowledge Base</h2><p className="mt-1 text-sm text-bark-muted">Browse documents indexed from your Google Drive.</p></div>
          <button onClick={handleSync} disabled={syncing} className="inline-flex items-center justify-center gap-2 rounded-xl bg-forest px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-forest-hover disabled:opacity-60"><RefreshCw size={15} className={syncing?'animate-spin':''}/>{syncing?'Syncing…':'Sync Google Drive'}</button>
        </header>
        {notice && <div className="rounded-xl border border-sage-border bg-sage-soft px-4 py-3 text-sm text-forest">{notice}</div>}
        {error && <div className="flex items-start gap-2 rounded-xl border border-clay-ink/25 bg-clay-soft px-4 py-3 text-sm text-clay-ink"><AlertCircle size={16}/><span>{error}</span></div>}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-paper p-5 shadow-sm"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sage-soft text-forest"><Files size={20}/></div><div><p className="text-xs text-bark-muted">Indexed documents</p><p className="font-serif text-2xl font-semibold text-bark">{documents.length}</p></div></div>
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-paper p-5 shadow-sm"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-beige text-forest"><FolderOpen size={20}/></div><div><p className="text-xs text-bark-muted">Indexed folders</p><p className="font-serif text-2xl font-semibold text-bark">{folders.length}</p></div></div>
        </section>
        <section className="space-y-4 rounded-2xl border border-line bg-paper p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-bark-soft"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search filenames or folders…" className="w-full rounded-xl border border-line bg-cream py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sage"/></div>
            <select value={folder} onChange={e=>setFolder(e.target.value)} className="rounded-xl border border-line bg-cream px-3 py-2.5 text-sm text-bark outline-none focus:border-sage"><option value="">All folders</option>{folders.map(f=><option key={f} value={f}>{f}</option>)}</select>
            <button onClick={load} className="rounded-xl border border-line bg-paper px-3 py-2.5 text-sm text-bark hover:bg-beige" title="Refresh documents"><RefreshCw size={15}/></button>
          </div>
          <div className="flex items-center justify-between text-xs text-bark-muted"><span>{loading?'Loading documents…':`${filtered.length} of ${documents.length} documents`}</span></div>
          {loading ? <p className="py-10 text-center text-sm text-bark-muted">Loading indexed documents…</p> :
            filtered.length ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{filtered.map(doc=><DocumentCard key={doc.doc_id || doc.file_name} doc={doc}/>)}</div> :
            <div className="py-12 text-center"><Files className="mx-auto mb-3 text-bark-soft" size={28}/><p className="text-sm font-medium text-bark">{documents.length?'No matching documents':'No indexed documents yet'}</p><p className="mt-1 text-xs text-bark-muted">{documents.length?'Try another search or folder.':'Sync Google Drive when you are ready to index files.'}</p>{documents.length > 0 && (query || folder) && <button type="button" onClick={()=>{setQuery('');setFolder('');}} className="mt-3 rounded-xl border border-line bg-cream px-3 py-1.5 text-xs font-medium text-bark hover:bg-beige">Clear filters</button>}</div>}
        </section>
      </div>
    </main>
  );
}
