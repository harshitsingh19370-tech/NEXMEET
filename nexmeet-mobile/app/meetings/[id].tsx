import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams } from 'expo-router';
import { API_URL, getMeetingWSUrl, meetingsApi } from '../../src/lib/api';
import { KEYS, secureGet } from '../../src/lib/storage';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../src/theme/colors';

export default function MeetingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, themeMode } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;

  const [tab, setTab] = useState<'transcript' | 'copilot' | 'mom'>('transcript');
  const [meeting, setMeeting] = useState<any>(null);
  const [segments, setSegments] = useState<any[]>([]);
  const [chatMsgs, setChatMsgs] = useState<any[]>([]);
  const [question, setQuestion] = useState('');
  const [mom, setMom] = useState<any>(null);
  const [actionItems, setActionItems] = useState<any[]>([]);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const wsRef = useRef<WebSocket | null>(null);

  const loadAll = useCallback(async () => {
    if (!id) return;
    try {
      const [mRes, trRes, chRes, aiRes] = await Promise.all([
        meetingsApi.get(id),
        meetingsApi.transcript(id),
        meetingsApi.chatHistory(id),
        meetingsApi.actionItems(id),
      ]);
      setMeeting(mRes.data);
      setSegments(Array.isArray(trRes.data) ? trRes.data : []);
      setChatMsgs(Array.isArray(chRes.data) ? chRes.data : []);
      setActionItems(Array.isArray(aiRes.data) ? aiRes.data : []);
      const momRes = await meetingsApi.getMom(id).catch(() => null);
      if (momRes?.data) setMom(momRes.data);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      const tok = await secureGet(KEYS.ACCESS_TOKEN);
      if (!tok || !active) return;
      const ws = new WebSocket(getMeetingWSUrl(id));
      wsRef.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: tok, last_sequence: 0 }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'transcript_segment' && msg.segment) {
            setSegments((prev) => (prev.some((s) => s.id === msg.segment.id) ? prev : [...prev, msg.segment]));
          }
        } catch {
          // ignore
        }
      };
    })();
    return () => {
      active = false;
      wsRef.current?.close();
    };
  }, [id]);

  async function handleJoinBot() {
    if (!id) return;
    setStatusMsg('Dispatching Recall.ai cloud bot...');
    try {
      const { data } = await meetingsApi.joinAgent(id);
      setStatusMsg(data?.message || 'Bot join requested');
      await loadAll();
    } catch (err: any) {
      setStatusMsg(err?.response?.data?.detail || 'Bot dispatch failed');
    }
  }

  async function handleStartMicRecording() {
    setStatusMsg('');
    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) {
      setStatusMsg('Microphone permission is required for In-Person recording.');
      return;
    }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
    const { recording: rec } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
    setRecording(rec);
    setStatusMsg('Recording in-person audio...');
  }

  async function handleStopAndTranscribe() {
    if (!recording || !id) return;
    setStatusMsg('Uploading & transcribing with Vachana STT...');
    await recording.stopAndUnloadAsync();
    const uri = recording.getURI();
    setRecording(null);
    if (!uri) return;
    try {
      const form = new FormData();
      form.append('audio_file', { uri, name: 'in_person.m4a', type: 'audio/m4a' } as any);
      form.append('language_code', meeting?.target_language || 'en');
      form.append('speaker_name', user?.name || 'Speaker');
      form.append('consent_confirmed', 'true');
      const { data } = await meetingsApi.uploadInPersonAudio(id, form);
      setStatusMsg(data?.transcript ? 'Transcribed & translated!' : 'No speech detected.');
      await loadAll();
    } catch (err: any) {
      setStatusMsg(err?.response?.data?.detail || 'Audio transcription failed.');
    }
  }

  async function handleAskCopilot() {
    if (!id || !question.trim()) return;
    const q = question.trim();
    setQuestion('');
    const { data } = await meetingsApi.chat(id, q);
    setChatMsgs((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: q },
      { id: `a-${Date.now()}`, role: 'assistant', content: data.answer },
    ]);
  }

  async function handleGenerateMom() {
    if (!id) return;
    const { data } = await meetingsApi.generateMom(id);
    setMom(data);
    await loadAll();
  }

  async function handleExportTranscript() {
    if (!id) return;
    const tok = await secureGet(KEYS.ACCESS_TOKEN);
    const url = `${API_URL}/api/meetings/${id}/transcript/export?format=txt`;
    const dest = `${FileSystem.documentDirectory}meeting_${id}.txt`;
    await FileSystem.downloadAsync(url, dest, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(dest);
    } else {
      setStatusMsg(`Saved transcript to ${dest}`);
    }
  }

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color={theme.gold} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={[styles.header, { backgroundColor: theme.card, borderBottomColor: theme.borderMuted }]}>
        <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{meeting?.title}</Text>
        <Text style={{ color: theme.gold, fontSize: 11 }}>
          {meeting?.provider} · {meeting?.lifecycle_state}
        </Text>
        {!!statusMsg && <Text style={{ color: theme.goldSoft, fontSize: 11, marginTop: 4 }}>{statusMsg}</Text>}

        <View style={styles.btnRow}>
          {meeting?.provider === 'in_person' ? (
            recording ? (
              <TouchableOpacity onPress={handleStopAndTranscribe} style={[styles.actionBtn, { backgroundColor: theme.danger }]}>
                <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 12 }}>Stop & Transcribe</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={handleStartMicRecording} style={[styles.actionBtn, { backgroundColor: theme.gold }]}>
                <Text style={{ color: '#080705', fontWeight: '700', fontSize: 12 }}>Record Mic</Text>
              </TouchableOpacity>
            )
          ) : (
            <TouchableOpacity onPress={handleJoinBot} style={[styles.actionBtn, { backgroundColor: theme.gold }]}>
              <Text style={{ color: '#080705', fontWeight: '700', fontSize: 12 }}>Dispatch Bot</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={handleExportTranscript} style={[styles.outlineBtn, { borderColor: theme.border }]}>
            <Text style={{ color: theme.goldSoft, fontSize: 12 }}>Export TXT</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={async () => {
              await meetingsApi.end(id!);
              await loadAll();
            }}
            style={[styles.outlineBtn, { borderColor: theme.danger }]}
          >
            <Text style={{ color: theme.danger, fontSize: 12 }}>End</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.tabsRow}>
          {(['transcript', 'copilot', 'mom'] as const).map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tabPill, tab === t && { backgroundColor: theme.gold }]}
            >
              <Text style={{ color: tab === t ? '#080705' : theme.textMuted, fontWeight: '700', fontSize: 12 }}>
                {t.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        {tab === 'transcript' &&
          (segments.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>Waiting for transcript segments...</Text>
          ) : (
            segments.map((s) => (
              <View key={s.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
                <Text style={{ color: theme.gold, fontSize: 11, fontWeight: '700' }}>{s.speaker_name}</Text>
                <Text style={{ color: theme.text, fontSize: 13, marginTop: 3 }}>{s.source_text}</Text>
                {!!s.translated_text && (
                  <Text style={{ color: theme.goldSoft, fontSize: 12, marginTop: 4 }}>{s.translated_text}</Text>
                )}
              </View>
            ))
          ))}

        {tab === 'copilot' && (
          <>
            {chatMsgs.map((m) => (
              <View key={m.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
                <Text style={{ color: theme.gold, fontSize: 10, fontWeight: '700' }}>{m.role.toUpperCase()}</Text>
                <Text style={{ color: theme.text, fontSize: 13, marginTop: 3 }}>{m.content}</Text>
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={question}
                onChangeText={setQuestion}
                placeholder="Ask AI Copilot about this meeting..."
                placeholderTextColor="#64748B"
                style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.borderMuted }]}
              />
              <TouchableOpacity onPress={handleAskCopilot} style={[styles.actionBtn, { backgroundColor: theme.gold }]}>
                <Text style={{ color: '#080705', fontWeight: '700', fontSize: 12 }}>Ask</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {tab === 'mom' && (
          <>
            <TouchableOpacity onPress={handleGenerateMom} style={[styles.actionBtn, { backgroundColor: theme.gold }]}>
              <Text style={{ color: '#080705', fontWeight: '700', fontSize: 13 }}>Generate / Refresh Summary & MoM</Text>
            </TouchableOpacity>
            {mom && (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={{ color: theme.gold, fontWeight: '700', fontSize: 12 }}>MEETING SUMMARY</Text>
                <Text style={{ color: theme.text, fontSize: 13, marginTop: 4 }}>{mom.summary}</Text>
              </View>
            )}
            {actionItems.map((ai) => (
              <View key={ai.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
                <Text style={{ color: theme.text, fontWeight: '600', fontSize: 13 }}>{ai.title}</Text>
                <Text style={{ color: theme.gold, fontSize: 11, marginTop: 2 }}>
                  Status: {ai.status} {ai.owner ? `· ${ai.owner}` : ''}
                </Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { padding: 14, borderBottomWidth: 1, gap: 8 },
  btnRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, alignItems: 'center' },
  outlineBtn: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1 },
  tabsRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  tabPill: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)' },
  card: { borderRadius: 14, padding: 12, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
});
