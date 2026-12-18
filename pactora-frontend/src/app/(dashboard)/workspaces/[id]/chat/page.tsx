'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { Hash, Send, Search, Plus, Trash2, Edit2, MessageSquare } from 'lucide-react';
import { getWorkspaceChatWSUrl, teamChatApi, workspacesApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

export default function WorkspaceTeamChatPage() {
  const params = useParams<{ id: string }>();
  const workspaceId = params?.id || '';
  const { user } = useAuthStore();

  const [channels, setChannels] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>('');
  const [messages, setMessages] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const wsRef = useRef<WebSocket | null>(null);

  const loadChannels = useCallback(async () => {
    if (!workspaceId) return;
    const [chRes, memRes] = await Promise.all([
      teamChatApi.channels(workspaceId),
      workspacesApi.members(workspaceId),
    ]);
    const list = Array.isArray(chRes.data) ? chRes.data : [];
    setChannels(list);
    setMembers(Array.isArray(memRes.data) ? memRes.data : []);
    if (!activeChannelId && list.length > 0) {
      setActiveChannelId(list[0].id);
    }
  }, [workspaceId, activeChannelId]);

  const loadMessages = useCallback(async () => {
    if (!workspaceId || !activeChannelId) return;
    const { data } = await teamChatApi.messages(workspaceId, activeChannelId, searchQuery || undefined);
    setMessages(Array.isArray(data) ? data : []);
  }, [workspaceId, activeChannelId, searchQuery]);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!workspaceId || typeof window === 'undefined') return;
    const token = localStorage.getItem('access_token') || '';
    if (!token) return;
    const ws = new WebSocket(getWorkspaceChatWSUrl(workspaceId, token));
    wsRef.current = ws;
    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data?.type === 'team_chat_message' && data.message?.channel_id === activeChannelId) {
          setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]));
        }
      } catch {
        // ignore
      }
    };
    return () => ws.close();
  }, [workspaceId, activeChannelId]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !activeChannelId) return;
    const { data } = await teamChatApi.sendMessage(workspaceId, activeChannelId, { content: draft.trim() });
    setDraft('');
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    const { data } = await teamChatApi.createChannel(workspaceId, {
      name: newChannelName.trim().toLowerCase().replace(/\s+/g, '-'),
      channel_type: 'channel',
    });
    setNewChannelName('');
    await loadChannels();
    setActiveChannelId(data.id);
  }

  async function handleStartDM(targetMember: any) {
    const { data } = await teamChatApi.createChannel(workspaceId, {
      name: `dm-${targetMember.name}`,
      channel_type: 'dm',
      is_private: true,
      target_user_id: targetMember.user_id,
    });
    await loadChannels();
    setActiveChannelId(data.id);
  }

  async function handleSaveEdit(msgId: string) {
    if (!editingText.trim()) return;
    await teamChatApi.editMessage(workspaceId, msgId, editingText.trim());
    setEditingId(null);
    await loadMessages();
  }

  async function handleDelete(msgId: string) {
    await teamChatApi.deleteMessage(workspaceId, msgId);
    await loadMessages();
  }

  const activeChannel = channels.find((c) => c.id === activeChannelId);

  return (
    <div className="p-6 max-w-7xl mx-auto h-[calc(100vh-5rem)] flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">Workspace Collaboration</p>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <MessageSquare size={20} className="text-amber-400" /> Team Chat
          </h1>
        </div>
        <div className="relative w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search messages..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#12100C] border border-white/10 text-xs text-white outline-none"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Channels & DMs */}
        <div className="rounded-2xl bg-[#12100C] border border-white/10 p-4 flex flex-col gap-4 overflow-y-auto">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Channels</p>
            <div className="space-y-1">
              {channels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChannelId(ch.id)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-left cursor-pointer ${
                    activeChannelId === ch.id ? 'bg-amber-500/20 text-amber-300 font-semibold' : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <Hash size={13} />
                  <span className="truncate">{ch.name}</span>
                </button>
              ))}
            </div>
            <form onSubmit={handleCreateChannel} className="mt-2 flex gap-1.5">
              <input
                type="text"
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder="New channel..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-white"
              />
              <button type="submit" className="p-1.5 rounded-lg bg-amber-500 text-black cursor-pointer">
                <Plus size={14} />
              </button>
            </form>
          </div>

          <div className="pt-3 border-t border-white/10">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Direct Messages</p>
            <div className="space-y-1">
              {members
                .filter((m) => m.user_id !== user?.id)
                .map((m) => (
                  <button
                    key={m.user_id}
                    type="button"
                    onClick={() => handleStartDM(m)}
                    className="w-full text-left px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-white/5 truncate cursor-pointer"
                  >
                    {m.name}
                  </button>
                ))}
            </div>
          </div>
        </div>

        {/* Message Feed */}
        <div className="md:col-span-3 rounded-2xl bg-[#12100C] border border-white/10 flex flex-col min-h-0">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
            <span className="text-sm font-semibold text-white">#{activeChannel?.name || 'general'}</span>
            <span className="text-[11px] text-slate-400">Workspace-isolated · Separate from Meeting AI Copilot</span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">No messages yet. Start the conversation.</p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="group rounded-xl bg-black/30 border border-white/5 px-4 py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-amber-300">{m.sender_name}</span>
                      <span className="text-[10px] text-slate-500">{new Date(m.created_at).toLocaleTimeString()}</span>
                      {m.is_edited && <span className="text-[10px] text-slate-500">(edited)</span>}
                    </div>
                    {m.sender_user_id === user?.id && (
                      <div className="flex items-center gap-2 opacity-80 group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(m.id);
                            setEditingText(m.content);
                          }}
                          className="text-slate-400 hover:text-amber-300 cursor-pointer"
                        >
                          <Edit2 size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m.id)}
                          className="text-slate-400 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                  {editingId === m.id ? (
                    <div className="flex gap-2 pt-1">
                      <input
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className="flex-1 px-2.5 py-1 rounded-lg bg-black/60 border border-amber-500/40 text-xs text-white"
                      />
                      <button type="button" onClick={() => handleSaveEdit(m.id)} className="px-2.5 py-1 rounded-lg bg-amber-500 text-black text-xs font-semibold">
                        Save
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-200">{m.content}</p>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSend} className="p-4 border-t border-white/10 flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Message #${activeChannel?.name || 'general'}...`}
              className="flex-1 px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white outline-none focus:border-amber-500/50"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 text-black font-semibold text-xs hover:bg-amber-400 cursor-pointer"
            >
              <Send size={14} /> Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
