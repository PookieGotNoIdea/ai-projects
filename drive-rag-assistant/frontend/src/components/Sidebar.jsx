import {
  BookOpen,
  Leaf,
  MessageSquare,
  Plus,
  Settings,
  Trash2,
} from 'lucide-react';

export default function Sidebar({
  page,
  onNavigate,
  status,
  stats,
  chats = [],
  activeChatId,
  onNewChat,
  onSelectChat,
  onDeleteChat,
}) {
  const navItems = [
    { id: 'documents', label: 'Knowledge Base', icon: BookOpen },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-line bg-paper px-4 py-4 lg:h-screen lg:w-64 lg:border-b-0 lg:border-r lg:px-4">
      {/* Brand */}
      <div className="mb-4 flex items-center gap-3 px-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-forest">
          <Leaf size={20} />
        </div>
        <div className="min-w-0">
          <h1 className="font-serif text-lg font-semibold leading-tight text-bark">
            Drive RAG
          </h1>
          <p className="text-[11px] leading-snug text-bark-muted">
            Your knowledge, thoughtfully connected.
          </p>
        </div>
      </div>

      {/* Primary New Chat CTA */}
      <button
        type="button"
        onClick={onNewChat}
        className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-3.5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-forest-hover"
      >
        <Plus size={16} />
        <span>New Chat</span>
      </button>

      {/* Workspace Navigation */}
      <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-bark-soft">
        Workspace
      </p>
      <nav className="mb-4 flex gap-2 lg:flex-col lg:gap-1">
        {navItems.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
              page === id
                ? 'bg-sage-soft font-semibold text-forest'
                : 'text-bark-muted hover:bg-beige hover:text-bark'
            }`}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Recent Chats */}
      <div className="flex min-h-0 flex-1 flex-col">
        <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-bark-soft">
          Recent Chats
        </p>
        <div className="flex max-h-40 flex-col gap-1 overflow-y-auto pr-0.5 lg:max-h-none lg:flex-1">
          {chats.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-bark-soft">
              No conversations yet.
            </p>
          ) : (
            chats.map((chat) => {
              const isSelected = page === 'ask' && activeChatId === chat.id;
              return (
                <div
                  key={chat.id}
                  className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                    isSelected
                      ? 'bg-sage-soft font-semibold text-forest'
                      : 'text-bark-muted hover:bg-beige hover:text-bark'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectChat(chat.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    title={chat.title}
                  >
                    <MessageSquare size={14} className="shrink-0" />
                    <span className="truncate">{chat.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteChat(chat.id);
                    }}
                    aria-label={`Delete ${chat.title}`}
                    title="Delete conversation"
                    className="shrink-0 rounded-lg p-1 text-bark-soft opacity-70 transition hover:bg-clay-soft hover:text-clay-ink group-hover:opacity-100"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Workspace Status */}
      <div className="mt-4 space-y-1 rounded-xl border border-line bg-cream px-3 py-2.5 text-xs text-bark-muted">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-medium text-bark">
            <span
              className={`h-2 w-2 rounded-full ${
                status === 'online'
                  ? 'bg-forest'
                  : status === 'checking'
                    ? 'bg-amber-500'
                    : 'bg-clay-ink'
              }`}
            />
            {status === 'online'
              ? 'Backend connected'
              : status === 'checking'
                ? 'Checking backend'
                : 'Backend offline'}
          </span>
          {stats?.indexed_documents != null && (
            <span className="tabular-nums text-[11px] text-bark-muted">
              {stats.indexed_documents} docs
            </span>
          )}
        </div>
        <p className="text-[11px] text-bark-soft">Local Workspace</p>
      </div>
    </aside>
  );
}
