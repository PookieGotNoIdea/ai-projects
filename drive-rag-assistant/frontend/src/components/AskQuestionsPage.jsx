import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileText,
  Folder,
  Leaf,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import { askQuestion, getDocuments } from '../api';
import MarkdownContent from './MarkdownContent';

const SUGGESTED_QUESTIONS = [
  'What is our refund policy?',
  'What is the hotel limit for grade G7 in a Tier 2 city?',
  'What are our company policies on compliance?',
  'What should I do if I lose my laptop?',
];

export default function AskQuestionsPage({
  activeChat,
  onSaveTurn,
  onStatus,
}) {
  const [documents, setDocuments] = useState([]);
  const [fileName, setFileName] = useState('');
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [pendingQuery, setPendingQuery] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    getDocuments()
      .then((res) => {
        setDocuments(Array.isArray(res) ? res : res.documents || []);
        onStatus?.('online');
      })
      .catch(() => {
        // Non-blocking: Ask Questions still works without preloaded metadata
      });
  }, [onStatus]);

  const messages = activeChat?.messages || [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, asking, pendingQuery]);

  const docByName = useMemo(() => {
    const map = new Map();
    for (const d of documents) {
      if (d?.file_name) map.set(d.file_name, d);
    }
    return map;
  }, [documents]);

  const submitQuery = async (rawText) => {
    const trimmed = (rawText ?? input).trim();
    if (!trimmed || asking) return;

    setAsking(true);
    setError('');
    setPendingQuery(trimmed);
    if (rawText === undefined) setInput('');

    try {
      const res = await askQuestion(trimmed, fileName || null);
      onStatus?.('online');
      onSaveTurn({
        query: trimmed,
        answer: res.answer,
        sources: Array.isArray(res.sources) ? res.sources : [],
        fileFilter: fileName || null,
      });
    } catch (err) {
      setError(err.message || 'Failed to get an answer from the RAG backend.');
      if (rawText === undefined) setInput(trimmed);
    } finally {
      setAsking(false);
      setPendingQuery(null);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitQuery();
    }
  };

  const showWelcome = messages.length === 0 && !pendingQuery;

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-cream lg:h-screen">
      {/* Subtle Top Scope Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper/70 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h2 className="truncate font-serif text-lg font-semibold text-bark">
            {activeChat?.title || 'New Conversation'}
          </h2>
        </div>
        {documents.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="chat-file-filter" className="text-xs text-bark-muted">
              Scope:
            </label>
            <select
              id="chat-file-filter"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              disabled={asking}
              className="max-w-[220px] rounded-xl border border-line bg-cream px-2.5 py-1.5 text-xs text-bark outline-none focus:border-sage"
            >
              <option value="">All documents ({documents.length})</option>
              {documents.map((d) => (
                <option key={d.doc_id || d.file_name} value={d.file_name}>
                  {d.file_name}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {/* Scrollable Chat Area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        {showWelcome ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-forest">
              <Leaf size={24} />
            </div>
            <h2 className="font-serif text-3xl font-semibold text-bark sm:text-4xl">
              Your knowledge, within reach.
            </h2>
            <p className="mt-2 max-w-md text-sm text-bark-muted">
              Ask questions. Explore your documents. Find answers backed by sources.
            </p>

            <div className="mt-8 w-full text-left">
              <p className="mb-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-bark-soft">
                <Sparkles size={13} className="text-forest" />
                Suggested questions
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submitQuery(q)}
                    disabled={asking}
                    className="rounded-2xl border border-line bg-paper p-4 text-left text-sm font-medium text-bark shadow-sm transition hover:border-sage-border hover:bg-sage-soft/50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-forest px-4 py-3 text-sm text-white shadow-sm sm:max-w-[75%]">
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {msg.content}
                    </p>
                    {msg.fileFilter && (
                      <p className="mt-1.5 text-[11px] text-white/80">
                        Scoped to: {msg.fileFilter}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex justify-start">
                  <article className="w-full space-y-4 rounded-2xl rounded-bl-sm border border-line bg-paper p-5 shadow-sm">
                    <MarkdownContent
                      content={msg.content}
                      sourcesCount={msg.sources?.length || 0}
                    />

                    <div className="space-y-2.5 border-t border-line/70 pt-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-bark-soft">
                        <BookOpen size={13} className="text-forest" />
                        Sources ({msg.sources?.length || 0})
                      </p>
                      {msg.sources && msg.sources.length > 0 ? (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {msg.sources.map((srcName) => {
                            const meta = docByName.get(srcName);
                            const fileType = meta?.file_type
                              ? meta.file_type.replace(/^\./, '').toUpperCase()
                              : null;
                            return (
                              <div
                                key={srcName}
                                className="flex items-start gap-3 rounded-xl border border-line bg-cream p-3"
                              >
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sage-soft text-forest">
                                  <FileText size={15} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="break-words text-xs font-semibold text-bark">
                                    {srcName}
                                  </p>
                                  {meta ? (
                                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-bark-muted">
                                      <span className="inline-flex items-center gap-1">
                                        <Folder size={11} />
                                        {meta.folder || 'Root'}
                                      </span>
                                      {fileType && (
                                        <>
                                          <span>·</span>
                                          <span>{fileType}</span>
                                        </>
                                      )}
                                      <span>·</span>
                                      <span>{meta.chunk_count} chunks</span>
                                    </p>
                                  ) : (
                                    <p className="mt-0.5 text-[11px] text-bark-muted">
                                      Cited source document
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-bark-muted">
                          No source documents were cited for this answer.
                        </p>
                      )}
                    </div>
                  </article>
                </div>
              )
            )}

            {pendingQuery && (
              <>
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-forest px-4 py-3 text-sm text-white shadow-sm sm:max-w-[75%]">
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {pendingQuery}
                    </p>
                  </div>
                </div>
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-bl-sm border border-sage-border bg-sage-soft px-4 py-3 text-sm text-forest">
                    <Loader2 size={16} className="animate-spin shrink-0" />
                    <span>Searching documents and generating answer…</span>
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-clay-ink/25 bg-clay-soft px-4 py-3 text-sm text-clay-ink">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Sticky Bottom Composer */}
      <div className="shrink-0 border-t border-line bg-paper/85 px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-end gap-2 rounded-2xl border border-line bg-cream p-2 shadow-sm focus-within:border-sage">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={asking}
              placeholder="Ask anything about your documents..."
              aria-label="Ask anything about your documents"
              className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-bark placeholder:text-bark-soft outline-none disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => submitQuery()}
              disabled={asking || !input.trim()}
              aria-label="Send question"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-forest px-4 text-sm font-medium text-white transition hover:bg-forest-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              {asking ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Send size={16} />
              )}
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <p className="mt-1.5 px-1 text-[11px] text-bark-soft">
            Enter to send · Shift+Enter for new line
            {fileName ? ` · Scoped to ${fileName}` : ''}
          </p>
        </div>
      </div>
    </main>
  );
}
