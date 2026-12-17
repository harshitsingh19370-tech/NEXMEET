import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { workspacesApi } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../src/theme/colors';

export default function DiscoverWorkspacesTab() {
  const router = useRouter();
  const { workspaces, refreshWorkspaces, setActiveWorkspace, themeMode } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;

  const [publicList, setPublicList] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [joinPolicy, setJoinPolicy] = useState<'invite_only' | 'approval_required' | 'open'>('invite_only');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await workspacesApi.discover({ q: query.trim() || undefined });
      setPublicList(Array.isArray(data) ? data : []);
    } catch {
      setPublicList([]);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate() {
    if (!name.trim()) return;
    try {
      const { data } = await workspacesApi.create({
        name: name.trim(),
        description: description.trim() || undefined,
        visibility,
        join_policy: joinPolicy,
      });
      await refreshWorkspaces();
      await setActiveWorkspace(data.id);
      setCreateOpen(false);
      setName('');
      setDescription('');
      router.push('/(tabs)');
    } catch (err: any) {
      setFeedback(err?.response?.data?.detail || 'Failed to create workspace');
    }
  }

  async function handleJoin(ws: any) {
    try {
      const { data } = await workspacesApi.join(ws.id);
      if (data?.status === 'joined') {
        await refreshWorkspaces();
        await setActiveWorkspace(ws.id);
        router.push('/(tabs)');
        return;
      }
      setFeedback(`Join request sent to ${ws.name}.`);
      await load();
    } catch (err: any) {
      setFeedback(err?.response?.data?.detail || 'Could not join workspace');
    }
  }

  function handleOpenInvite() {
    const raw = inviteToken.trim();
    if (!raw) return;
    const tok = raw.includes('/invite/') ? raw.split('/invite/').pop()?.split('?')[0] || '' : raw;
    if (tok) router.push(`/invite/${tok}`);
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <TouchableOpacity onPress={() => setCreateOpen(true)} style={[styles.goldBtn, { backgroundColor: theme.gold }]}>
          <Text style={{ color: '#080705', fontWeight: '700', fontSize: 13 }}>+ Create Workspace</Text>
        </TouchableOpacity>
      </View>

      {!!feedback && <Text style={{ color: theme.goldSoft, fontSize: 12 }}>{feedback}</Text>}

      {/* Paste Invitation Link */}
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>Join with Invitation Link / Token</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <TextInput
            value={inviteToken}
            onChangeText={setInviteToken}
            placeholder="Paste invite token or URL..."
            placeholderTextColor="#64748B"
            style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.borderMuted }]}
          />
          <TouchableOpacity onPress={handleOpenInvite} style={[styles.goldBtn, { backgroundColor: theme.gold }]}>
            <Text style={{ color: '#080705', fontWeight: '700', fontSize: 12 }}>Open</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* My Workspaces */}
      <Text style={[styles.heading, { color: theme.text }]}>My Workspaces ({workspaces.length})</Text>
      {workspaces.map((ws) => (
        <View key={ws.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15 }}>{ws.name}</Text>
          <Text style={{ color: theme.gold, fontSize: 11, marginTop: 2 }}>
            {ws.my_role} · {ws.member_count} members · {ws.plan}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <TouchableOpacity
              onPress={async () => {
                await setActiveWorkspace(ws.id);
                router.push('/(tabs)');
              }}
              style={[styles.smallBtn, { backgroundColor: theme.gold }]}
            >
              <Text style={{ color: '#080705', fontWeight: '700', fontSize: 12 }}>Open</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push(`/workspaces/${ws.id}/chat`)}
              style={[styles.smallBtnOutline, { borderColor: theme.border }]}
            >
              <Text style={{ color: theme.goldSoft, fontSize: 12 }}>Chat</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push(`/workspaces/${ws.id}/team`)}
              style={[styles.smallBtnOutline, { borderColor: theme.border }]}
            >
              <Text style={{ color: theme.goldSoft, fontSize: 12 }}>Team</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      {/* Discover Public Workspaces */}
      <Text style={[styles.heading, { color: theme.text }]}>Discover Public Workspaces</Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search public organizations..."
        placeholderTextColor="#64748B"
        style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.borderMuted }]}
      />
      {publicList.map((ws) => (
        <View key={ws.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{ws.name}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
            {ws.industry || 'General'} · {ws.member_count} members · {ws.join_policy}
          </Text>
          {!ws.is_member && !ws.pending_request && ws.join_policy !== 'invite_only' && (
            <TouchableOpacity
              onPress={() => handleJoin(ws)}
              style={[styles.smallBtn, { backgroundColor: theme.gold, marginTop: 8, alignSelf: 'flex-start' }]}
            >
              <Text style={{ color: '#080705', fontWeight: '700', fontSize: 12 }}>
                {ws.join_policy === 'open' ? 'Join Workspace' : 'Request Access'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ))}

      {/* Create Workspace Modal */}
      <Modal visible={createOpen} transparent animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>Create Workspace (Free Plan)</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Workspace Name"
              placeholderTextColor="#64748B"
              style={[styles.input, { color: theme.text, borderColor: theme.borderMuted }]}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Description (optional)"
              placeholderTextColor="#64748B"
              style={[styles.input, { color: theme.text, borderColor: theme.borderMuted }]}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => setVisibility(visibility === 'private' ? 'public' : 'private')}
                style={[styles.smallBtnOutline, { borderColor: theme.border, flex: 1 }]}
              >
                <Text style={{ color: theme.goldSoft, fontSize: 12, textAlign: 'center' }}>
                  Visibility: {visibility}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  setJoinPolicy(
                    joinPolicy === 'invite_only'
                      ? 'approval_required'
                      : joinPolicy === 'approval_required'
                      ? 'open'
                      : 'invite_only'
                  )
                }
                style={[styles.smallBtnOutline, { borderColor: theme.border, flex: 1 }]}
              >
                <Text style={{ color: theme.goldSoft, fontSize: 12, textAlign: 'center' }}>
                  Join: {joinPolicy}
                </Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={handleCreate} style={[styles.goldBtn, { backgroundColor: theme.gold }]}>
              <Text style={{ color: '#080705', fontWeight: '700', textAlign: 'center' }}>Create Workspace</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCreateOpen(false)}>
              <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 6 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  heading: { fontSize: 16, fontWeight: '700', marginTop: 6 },
  card: { borderRadius: 16, padding: 14, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  goldBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center' },
  smallBtn: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  smallBtnOutline: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: 20, padding: 18, borderWidth: 1, gap: 10 },
});
