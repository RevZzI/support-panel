/*
TidePvP Support Admin Panel (single-file React component)
- Default export a React component ready to paste into a Create React App / Vite React project.
- Styling: Tailwind CSS utility classes (assumes Tailwind is configured in the host project).
- Behavior: uses Telegram WebApp API (window.Telegram.WebApp) to get admin info and to close the webapp.
- Network: expects a backend API under the same origin or configured CORS. Endpoints used (examples):
    GET  /api/tickets?filter=new|in_progress|closed&search=...   -> list of tickets
    GET  /api/tickets/:id                                      -> ticket details + replies
    POST /api/tickets/:id/replies                              -> { message }
    POST /api/tickets/:id/action                               -> { action: 'take'|'close' }

- If backend is not available, component falls back to local mock data so you can test UI.

Deployment quick-start:
1. Create a Vite React app: `npm create vite@latest support-panel -- --template react`.
2. Install Tailwind per docs, enable JIT, add to index.css.
3. Paste this component into src/App.jsx and run `npm run dev`.
4. Deploy to Vercel/Netlify and copy its URL to your Telegram bot: setWebApp (or use BotFather to set Web App URL for a menu button), or create a deep-link.
5. Implement the backend API routes (Python FastAPI / Node Express) to persist and sync tickets.

Security:
- On initial load, the WebApp provides `window.Telegram.WebApp.initData` and `initDataUnsafe` containing the user ID. Verify admin IDs server-side before showing sensitive data.
- Do NOT rely solely on client-side checks. The WebApp should call server API with the Telegram user ID and server must verify admin privileges.

This component focuses on UX: ticket list, search, filters, ticket view, replies, actions.
*/

import React, { useEffect, useState, useMemo } from 'react';

// Helper: pretty date
function fmtDate(ts) {
  const d = new Date(ts);
  return d.toLocaleString();
}

export default function SupportAdminPanel() {
  const [initialized, setInitialized] = useState(false);
  const [webAppInfo, setWebAppInfo] = useState(null);

  const [tickets, setTickets] = useState([]); // list
  const [selectedTicket, setSelectedTicket] = useState(null); // full ticket
  const [filter, setFilter] = useState('new');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  // Local mock data (used if backend fetch fails)
  const mockTickets = useMemo(() => ([
    {
      id: 1,
      user_id: 123456,
      username: 'Player123',
      subject: 'Не могу зайти в сундуки',
      message: 'Сундуки пустые у меня на базе, хотя вещи должны быть.',
      status: 'new',
      created_at: Date.now() - 1000 * 60 * 60,
      updated_at: Date.now() - 1000 * 60 * 60,
    },
    {
      id: 2,
      user_id: 234567,
      username: 'KillerPro',
      subject: 'Пропали вещи',
      message: 'У меня пропали вещи после вайпа?',
      status: 'in_progress',
      created_at: Date.now() - 1000 * 60 * 60 * 24,
      updated_at: Date.now() - 1000 * 60 * 60 * 12,
    },
    {
      id: 3,
      user_id: 345678,
      username: 'Steve',
      subject: 'Спасибо',
      message: 'Проблема решена, спасибо.',
      status: 'closed',
      created_at: Date.now() - 1000 * 60 * 60 * 48,
      updated_at: Date.now() - 1000 * 60 * 60 * 47,
    },
  ]), []);

  // Init Telegram WebApp info
  useEffect(() => {
    try {
      if (window.Telegram && window.Telegram.WebApp) {
        const w = window.Telegram.WebApp;
        w.expand && w.expand();
        setWebAppInfo({
          user: w.initDataUnsafe?.user || null,
          initData: w.initData || null,
        });
      }
    } catch (e) {
      console.warn('Telegram WebApp unavailable in this environment');
    } finally {
      setInitialized(true);
    }
  }, []);

  // Fetch ticket list (from backend or mock)
  useEffect(() => {
    async function fetchTickets() {
      setLoading(true);
      try {
        const params = new URLSearchParams({ filter, search });
        const res = await fetch(`/api/tickets?${params.toString()}`);
        if (!res.ok) throw new Error('no api');
        const data = await res.json();
        setTickets(data);
      } catch (err) {
        // fallback to mock
        console.warn('Using mock tickets (backend not reachable)', err.message);
        setTickets(mockTickets.filter(t => filter === 'all' ? true : t.status === filter).filter(t => {
          if (!search) return true;
          const s = search.toLowerCase();
          return (t.username || '').toLowerCase().includes(s) || (t.subject || '').toLowerCase().includes(s) || String(t.id) === s;
        }));
      } finally {
        setLoading(false);
      }
    }
    fetchTickets();
  }, [filter, search, mockTickets]);

  // Fetch a single ticket details
  async function openTicket(id) {
    setLoading(true);
    try {
      const res = await fetch(`/api/tickets/${id}`);
      if (!res.ok) throw new Error('no api');
      const data = await res.json();
      setSelectedTicket(data);
    } catch (err) {
      // fallback: build from tickets + mock replies
      const t = tickets.find(x => x.id === id) || mockTickets.find(x => x.id === id);
      if (t) {
        setSelectedTicket({
          ...t,
          replies: [
            { id: 1, sender: 'user', message: t.message, created_at: t.created_at },
            // example admin reply if in_progress
            ...(t.status === 'in_progress' ? [{ id: 2, sender: 'admin', message: 'Взял в работу — проверяю приват', created_at: t.updated_at }] : [])
          ]
        });
      }
    } finally {
      setLoading(false);
    }
  }

  async function sendReply(ticketId, text) {
    if (!text) return;
    setSendingReply(true);
    try {
      const res = await fetch(`/api/tickets/${ticketId}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      if (!res.ok) throw new Error('no api');
      const newReply = await res.json();
      setSelectedTicket(prev => ({ ...prev, replies: [...(prev.replies||[]), newReply], updated_at: Date.now() }));
    } catch (err) {
      // fallback: just append local reply
      setSelectedTicket(prev => ({ ...prev, replies: [...(prev.replies||[]), { id: Date.now(), sender: 'admin', message: text, created_at: Date.now() }], updated_at: Date.now() }));
    } finally {
      setSendingReply(false);
    }
  }

  async function ticketAction(ticketId, action) {
    setLoading(true);
    try {
      const res = await fetch(`/api/tickets/${ticketId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error('no api');
      const updated = await res.json();
      // refresh list and selected
      setTickets(prev => prev.map(t => t.id === ticketId ? updated : t));
      if (selectedTicket && selectedTicket.id === ticketId) setSelectedTicket(updated);
    } catch (err) {
      // local fallback
      setTickets(prev => prev.map(t => t.id === ticketId ? ({ ...t, status: action === 'close' ? 'closed' : (action === 'take' ? 'in_progress' : t.status), updated_at: Date.now() }) : t));
      setSelectedTicket(prev => prev ? ({ ...prev, status: action === 'close' ? 'closed' : (action === 'take' ? 'in_progress' : prev.status), updated_at: Date.now() }) : prev);
    } finally {
      setLoading(false);
    }
  }

  if (!initialized) return (<div className="p-4">Загрузка...</div>);

  return (
    <div className="min-h-screen bg-slate-50 p-4 font-sans text-slate-900">
      <header className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-semibold">TidePvP Support Panel</h1>
          <p className="text-sm text-slate-500">Админ-панель — ответы на обращения игроков</p>
        </div>
        <div className="flex items-center gap-2">
          {webAppInfo?.user ? (
            <div className="text-sm text-slate-700">{webAppInfo.user.first_name} {webAppInfo.user.last_name ? webAppInfo.user.last_name : ''} <span className="text-xs text-slate-400">@{webAppInfo.user.username || ''}</span></div>
          ) : (
            <div className="text-sm text-slate-400">WebApp: неавторизовано</div>
          )}
          <button onClick={() => window.Telegram?.WebApp?.close()} className="px-3 py-1 rounded-md border text-sm">Закрыть</button>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Left column: filters + list */}
        <div className="col-span-1 md:col-span-1">
          <div className="bg-white p-3 rounded-2xl shadow-sm">
            <div className="flex gap-2 mb-3">
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Поиск по нику, теме или ID" className="flex-1 px-3 py-2 border rounded-lg focus:outline-none focus:ring" />
              <button onClick={() => { setSearch(''); }} className="px-3 py-2 rounded-lg border">Очистить</button>
            </div>
            <div className="flex gap-2 mb-3 text-sm">
              {['new','in_progress','closed','all'].map(f => (
                <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1 rounded-full text-xs ${filter===f? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'}`}>{f === 'new' ? 'Новые' : f === 'in_progress' ? 'В работе' : f === 'closed' ? 'Закрытые' : 'Все'}</button>
              ))}
            </div>

            <div className="divide-y">
              {loading && <div className="p-3 text-sm text-slate-500">Загружаем...</div>}
              {!loading && tickets.length === 0 && <div className="p-3 text-sm text-slate-400">Нет тикетов</div>}
              {tickets.map(ticket => (
                <div key={ticket.id} onClick={() => openTicket(ticket.id)} className={`p-3 cursor-pointer hover:bg-slate-50 flex justify-between items-start gap-3 ${selectedTicket && selectedTicket.id === ticket.id ? 'bg-slate-50' : ''}`}>
                  <div>
                    <div className="flex items-center gap-2">
                      <div className={`w-2.5 h-2.5 rounded-full ${ticket.status === 'new' ? 'bg-green-500' : ticket.status === 'in_progress' ? 'bg-yellow-500' : 'bg-red-500'}`}></div>
                      <div className="text-sm font-medium">@{ticket.username || '—'}</div>
                      <div className="text-xs text-slate-400 ml-2">#{ticket.id}</div>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">{ticket.subject}</div>
                  </div>
                  <div className="text-xs text-slate-400">{new Date(ticket.created_at).toLocaleDateString()}</div>
                </div>
              ))}
            </div>

          </div>
        </div>

        {/* Middle: ticket view */}
        <div className="col-span-1 md:col-span-2">
          <div className="bg-white p-4 rounded-2xl shadow-sm min-h-[320px]">
            {!selectedTicket && (
              <div className="flex flex-col items-center justify-center h-64 text-slate-400">
                <div className="text-lg font-medium mb-2">Выберите тикет слева</div>
                <div className="text-sm">Или нажмите кнопку обновить, чтобы перезагрузить список</div>
                <div className="mt-4">
                  <button onClick={() => { setFilter('new'); setSearch(''); }} className="px-4 py-2 rounded-lg border">Показать новые</button>
                </div>
              </div>
            )}

            {selectedTicket && (
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-lg font-semibold">#{selectedTicket.id} — {selectedTicket.subject}</div>
                    <div className="text-sm text-slate-500">@{selectedTicket.username} · {fmtDate(selectedTicket.created_at)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className={`text-sm px-3 py-1 rounded-full ${selectedTicket.status === 'new' ? 'bg-green-50 text-green-700' : selectedTicket.status === 'in_progress' ? 'bg-yellow-50 text-yellow-700' : 'bg-red-50 text-red-700'}`}>{selectedTicket.status}</div>
                  </div>
                </div>

                <div className="border rounded-lg p-3 bg-slate-50">
                  <div className="text-sm text-slate-700">Сообщение игрока:</div>
                  <div className="mt-2 text-sm text-slate-800">{selectedTicket.message}</div>
                </div>

                <div className="flex flex-col gap-2 max-h-64 overflow-auto">
                  {(selectedTicket.replies || []).map(r => (
                    <div key={r.id} className={`p-3 rounded-lg ${r.sender === 'admin' ? 'self-end bg-slate-100' : 'self-start bg-white'}`}>
                      <div className="text-xs text-slate-400">{r.sender === 'admin' ? 'Админ' : 'Игрок'} · {fmtDate(r.created_at)}</div>
                      <div className="mt-1 text-sm">{r.message}</div>
                    </div>
                  ))}
                </div>

                <ReplyBox onSend={text => sendReply(selectedTicket.id, text)} disabled={sendingReply} />

                <div className="flex gap-2">
                  <button onClick={() => ticketAction(selectedTicket.id, 'take')} className="px-3 py-2 rounded-lg border">✅ Взять в работу</button>
                  <button onClick={() => ticketAction(selectedTicket.id, 'close')} className="px-3 py-2 rounded-lg border">🔒 Закрыть тикет</button>
                  <button onClick={() => { setSelectedTicket(null); }} className="px-3 py-2 rounded-lg border ml-auto">Назад</button>
                </div>

              </div>
            )}

          </div>
        </div>

      </div>

    </div>
  );
}

function ReplyBox({ onSend, disabled }) {
  const [text, setText] = useState('');
  return (
    <div className="mt-2">
      <textarea value={text} onChange={e => setText(e.target.value)} className="w-full p-3 border rounded-lg min-h-[80px]" placeholder="Ответить игроку..."></textarea>
      <div className="flex gap-2 mt-2">
        <button onClick={() => { if (text.trim()) { onSend(text.trim()); setText(''); } }} disabled={disabled} className="px-4 py-2 rounded-lg bg-slate-800 text-white">Отправить</button>
        <button onClick={() => setText('')} className="px-4 py-2 rounded-lg border">Очистить</button>
        <div className="ml-auto text-xs text-slate-400">Нажмите отправить, чтобы ответить игроку через бота</div>
      </div>
    </div>
  );
}
