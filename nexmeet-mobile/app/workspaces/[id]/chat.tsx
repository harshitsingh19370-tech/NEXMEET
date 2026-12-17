import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { getWorkspaceChatWSUrl, teamChatApi } from '../../../src/lib/api';
import { KEYS, secureGet } from '../../../src/lib/storage';
import { useAuthStore } from '../../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../../src/theme/colors';

export default function WorkspaceChatScreen() {
  const { id: workspaceId } = useLocalSearchParams<{ id: string }>();
  const { themeMode } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;

  const activePillTextColor = themeMode === 'light' ? '#FFFFFF' : '#080705';

  const [channels, setChannels] = useState<any[]>([]);
  const [activeChannelId, setActiveChannelId] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState('');

  const loadChannels = useCallback(async () => {
    if (!workspaceId) return;
    const { data } = await teamChatApi.channels(workspaceId);
    const list = Array.isArray(data) ? data : [];
    setChannels(list);
    if (!activeChannelId && list.length > 0) setActiveChannelId(list[0].id);
  }, [workspaceId, activeChannelId]);

  const loadMessages = useCallback(async () => {
    if (!workspaceId || !activeChannelId) return;
    const { data } = await teamChatApi.messages(workspaceId, activeChannelId);
    setMessages(Array.isArray(data) ? data : []);
  }, [workspaceId, activeChannelId]);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!workspaceId) return;
    let ws: WebSocket | null = null;
    (async () => {
      const tok = await secureGet(KEYS.ACCESS_TOKEN);
      if (!tok) return;
      ws = new WebSocket(getWorkspaceChatWSUrl(workspaceId, tok));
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
    })();
    return () => ws?.close();
  }, [workspaceId, activeChannelId]);

  async function handleSend() {
    if (!workspaceId || !activeChannelId || !draft.trim()) return;
    const { data } = await teamChatApi.sendMessage(workspaceId, activeChannelId, draft.trim());
    setDraft('');
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 54, paddingHorizontal: 12, paddingTop: 10, backgroundColor: theme.card, borderBottomWidth: 1, borderBottomColor: theme.borderMuted }}
      >
        {channels.map((c) => (
          <TouchableOpacity
            key={c.id}
            onPress={() => setActiveChannelId(c.id)}
            style={[
              styles.chPill,
              { borderColor: theme.borderMuted, backgroundColor: theme.bg },
              activeChannelId === c.id && { backgroundColor: theme.gold, borderColor: theme.gold },
            ]}
          >
            <Text style={{ color: activeChannelId === c.id ? activePillTextColor : theme.text, fontWeight: '700', fontSize: 12 }}>
              #{c.name}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={{ padding: 14, gap: 8 }}>
        {messages.map((m) => (
          <View key={m.id} style={[styles.msgCard, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
            <Text style={{ color: theme.gold, fontSize: 11, fontWeight: '700' }}>{m.sender_name}</Text>
            <Text style={{ color: theme.text, fontSize: 13, marginTop: 2 }}>{m.content}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.composer, { backgroundColor: theme.card, borderTopColor: theme.borderMuted }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Message team..."
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.borderMuted }]}
        />
        <TouchableOpacity onPress={handleSend} style={[styles.sendBtn, { backgroundColor: theme.gold }]}>
          <Text style={{ color: activePillTextColor, fontWeight: '700', fontSize: 12 }}>Send</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, marginRight: 8, height: 34 },
  msgCard: { borderRadius: 12, padding: 11, borderWidth: 1 },
  composer: { flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1 },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  sendBtn: { borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
});
