import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar';
import KnowledgeBasePage from './components/KnowledgeBasePage';
import AskQuestionsPage from './components/AskQuestionsPage';
import SettingsPage from './components/SettingsPage';
import { getDashboard } from './api';

const CHATS_STORAGE_KEY = 'drive_rag_chats_v1';
const ACTIVE_CHAT_KEY = 'drive_rag_active_chat_v1';

function loadChats() {
  try {
    const raw = localStorage.getItem(CHATS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadActiveChatId(chats) {
  try {
    const id = localStorage.getItem(ACTIVE_CHAT_KEY);
    return id && chats.some((c) => c.id === id) ? id : null;
  } catch {
    return null;
  }
}

function makeTitle(query) {
  const clean = String(query || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Conversation';
  return clean.length > 44 ? `${clean.slice(0, 44)}…` : clean;
}

export default function App() {
  const [chats, setChats] = useState(loadChats);
  const [activeChatId, setActiveChatId] = useState(() =>
    loadActiveChatId(loadChats())
  );
  const [page, setPage] = useState('ask');
  const [status, setStatus] = useState('checking');
  const [stats, setStats] = useState(null);

  useEffect(() => {
    getDashboard()
      .then((data) => {
        setStats(data);
        setStatus('online');
      })
      .catch(() => setStatus('offline'));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(chats));
    } catch {
      // Ignore storage quota errors
    }
  }, [chats]);

  useEffect(() => {
    try {
      if (activeChatId) {
        localStorage.setItem(ACTIVE_CHAT_KEY, activeChatId);
      } else {
        localStorage.removeItem(ACTIVE_CHAT_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeChatId]);

  const activeChat = chats.find((c) => c.id === activeChatId) || null;

  const handleNewChat = () => {
    setActiveChatId(null);
    setPage('ask');
  };

  const handleSelectChat = (chatId) => {
    setActiveChatId(chatId);
    setPage('ask');
  };

  const handleDeleteChat = (chatId) => {
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChatId === chatId) {
      setActiveChatId(null);
    }
  };

  const handleSaveTurn = ({ query, answer, sources, fileFilter }) => {
    const now = new Date().toISOString();
    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: query,
      fileFilter: fileFilter || null,
      sources: [],
      createdAt: now,
    };
    const assistantMsg = {
      id: `a_${Date.now() + 1}`,
      role: 'assistant',
      content: answer,
      fileFilter: fileFilter || null,
      sources: Array.isArray(sources) ? sources : [],
      createdAt: now,
    };

    if (!activeChatId) {
      const newId = `chat_${Date.now().toString(36)}`;
      const newChat = {
        id: newId,
        title: makeTitle(query),
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, assistantMsg],
      };
      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(newId);
      return;
    }

    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChatId
          ? {
              ...c,
              updatedAt: now,
              messages: [...c.messages, userMsg, assistantMsg],
            }
          : c
      )
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-cream lg:flex-row">
      <Sidebar
        page={page}
        onNavigate={setPage}
        status={status}
        stats={stats}
        chats={chats}
        activeChatId={activeChatId}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
      />
      {page === 'documents' ? (
        <KnowledgeBasePage onStatus={setStatus} />
      ) : page === 'ask' ? (
        <AskQuestionsPage
          activeChat={activeChat}
          onSaveTurn={handleSaveTurn}
          onStatus={setStatus}
        />
      ) : (
        <SettingsPage stats={stats} status={status} />
      )}
    </div>
  );
}
