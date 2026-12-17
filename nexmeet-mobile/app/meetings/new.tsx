import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Switch,
} from 'react-native';
import { useRouter } from 'expo-router';
import { meetingsApi, workspacesApi } from '../../src/lib/api';
import { addMeetingToDeviceCalendar } from '../../src/lib/native';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../src/theme/colors';

export default function NewMeetingScreen() {
  const router = useRouter();
  const { user, workspaces, activeWorkspaceId, themeMode } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;

  const [mode, setMode] = useState<'online' | 'in_person'>('online');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState(user?.preferred_language || 'en');
  const [scope, setScope] = useState<'personal' | 'workspace'>(activeWorkspaceId ? 'workspace' : 'personal');
  const [visibility, setVisibility] = useState<'workspace' | 'restricted' | 'private'>('workspace');
  const [members, setMembers] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [addToCalendar, setAddToCalendar] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (scope === 'workspace' && activeWorkspaceId) {
      workspacesApi
        .members(activeWorkspaceId)
        .then((res) => setMembers(Array.isArray(res.data) ? res.data : []))
        .catch(() => setMembers([]));
    }
  }, [scope, activeWorkspaceId]);

  function toggleMember(uid: string) {
    setSelectedIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  }

  async function handleCreate() {
    if (!consent) {
      setError('Participant recording & transcription consent is required.');
      return;
    }
    const finalUrl = mode === 'in_person' ? `inperson://mobile-${Date.now()}` : meetingUrl.trim();
    if (mode === 'online' && !finalUrl) {
      setError('Enter a Zoom, Google Meet, Microsoft Teams, or mock:// URL.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const { data: meeting } = await meetingsApi.create({
        meeting_url: finalUrl,
        title: title.trim() || (mode === 'in_person' ? 'In-Person Meeting' : 'Team Sync'),
        target_language: language,
        meeting_type: scope,
        workspace_id: scope === 'workspace' ? activeWorkspaceId : null,
        visibility: scope === 'workspace' ? visibility : 'private',
        participant_user_ids: scope === 'workspace' && selectedIds.length > 0 ? selectedIds : undefined,
      });
      await meetingsApi.grantConsent(meeting.id);
      if (addToCalendar) {
        await addMeetingToDeviceCalendar(meeting.title, `NEXMEET (${mode})`, new Date()).catch(() => {});
      }
      router.replace(`/meetings/${meeting.id}`);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to create meeting.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={styles.container}>
      <Text style={{ color: theme.gold, fontSize: 11, fontWeight: '700' }}>MEETING MODE</Text>
      <View style={styles.row}>
        <TouchableOpacity
          onPress={() => setMode('online')}
          style={[styles.pill, mode === 'online' && { borderColor: theme.gold, backgroundColor: 'rgba(212,175,55,0.15)' }]}
        >
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>Online (Recall.ai Bot)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setMode('in_person')}
          style={[styles.pill, mode === 'in_person' && { borderColor: theme.gold, backgroundColor: 'rgba(212,175,55,0.15)' }]}
        >
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>In-Person (Native Mic)</Text>
        </TouchableOpacity>
      </View>

      {mode === 'online' && (
        <>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>Meeting Link (Zoom / Meet / Teams)</Text>
          <TextInput
            value={meetingUrl}
            onChangeText={setMeetingUrl}
            autoCapitalize="none"
            placeholder="https://meet.google.com/xxx-yyyy-zzz"
            placeholderTextColor="#64748B"
            style={[styles.input, { color: theme.text, borderColor: theme.borderMuted }]}
          />
        </>
      )}

      <Text style={{ color: theme.textMuted, fontSize: 12 }}>Meeting Title</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="e.g. Q4 Product Review"
        placeholderTextColor="#64748B"
        style={[styles.input, { color: theme.text, borderColor: theme.borderMuted }]}
      />

      <Text style={{ color: theme.textMuted, fontSize: 12 }}>Target Language (en, hi, gu, ta, ...)</Text>
      <TextInput
        value={language}
        onChangeText={setLanguage}
        autoCapitalize="none"
        style={[styles.input, { color: theme.text, borderColor: theme.borderMuted }]}
      />

      {workspaces.length > 0 && activeWorkspaceId && (
        <>
          <Text style={{ color: theme.gold, fontSize: 11, fontWeight: '700', marginTop: 4 }}>CONTEXT</Text>
          <View style={styles.row}>
            <TouchableOpacity
              onPress={() => setScope('personal')}
              style={[styles.pill, scope === 'personal' && { borderColor: theme.gold }]}
            >
              <Text style={{ color: theme.text, fontSize: 12 }}>Personal</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setScope('workspace')}
              style={[styles.pill, scope === 'workspace' && { borderColor: theme.gold }]}
            >
              <Text style={{ color: theme.text, fontSize: 12 }}>Workspace</Text>
            </TouchableOpacity>
          </View>

          {scope === 'workspace' && (
            <>
              <TouchableOpacity
                onPress={() =>
                  setVisibility(visibility === 'workspace' ? 'restricted' : visibility === 'restricted' ? 'private' : 'workspace')
                }
                style={[styles.pill, { borderColor: theme.border }]}
              >
                <Text style={{ color: theme.goldSoft, fontSize: 12 }}>Visibility: {visibility}</Text>
              </TouchableOpacity>
              {members.map((m) => (
                <TouchableOpacity
                  key={m.user_id}
                  onPress={() => toggleMember(m.user_id)}
                  style={[
                    styles.memberRow,
                    selectedIds.includes(m.user_id) && { borderColor: theme.gold, backgroundColor: 'rgba(212,175,55,0.12)' },
                  ]}
                >
                  <Text style={{ color: theme.text, fontSize: 13 }}>{m.name}</Text>
                  <Text style={{ color: theme.gold, fontSize: 11 }}>
                    {selectedIds.includes(m.user_id) ? 'Selected' : m.role}
                  </Text>
                </TouchableOpacity>
              ))}
            </>
          )}
        </>
      )}

      <View style={styles.switchLine}>
        <Text style={{ color: theme.text, fontSize: 13, flex: 1 }}>Add reminder to Device Calendar</Text>
        <Switch value={addToCalendar} onValueChange={setAddToCalendar} />
      </View>

      <View style={styles.switchLine}>
        <Text style={{ color: theme.text, fontSize: 12, flex: 1 }}>
          I confirm all participants consented to AI recording & transcription.
        </Text>
        <Switch value={consent} onValueChange={setConsent} />
      </View>

      {!!error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}

      <TouchableOpacity
        onPress={handleCreate}
        disabled={submitting}
        style={[styles.submitBtn, { backgroundColor: theme.gold }]}
      >
        <Text style={{ color: '#080705', fontWeight: '800', fontSize: 14 }}>
          {submitting ? 'Creating...' : 'Create & Open Meeting'}
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  pill: { flex: 1, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14 },
  memberRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 11, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  switchLine: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  submitBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
});
