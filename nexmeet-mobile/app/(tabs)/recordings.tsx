import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { recordingsApi } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../src/theme/colors';

export default function RecordingsTab() {
  const router = useRouter();
  const { activeWorkspaceId, themeMode } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;
  const [recordings, setRecordings] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data } = await recordingsApi.list({
        workspace_id: activeWorkspaceId || undefined,
      });
      setRecordings(Array.isArray(data) ? data : []);
    } catch {
      setRecordings([]);
    } finally {
      setRefreshing(false);
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={theme.gold} />}
    >
      <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>
        {activeWorkspaceId ? 'Workspace Recordings' : 'My Personal Recordings'} ({recordings.length})
      </Text>
      {recordings.map((r) => (
        <TouchableOpacity
          key={r.id}
          onPress={() => router.push(`/meetings/${r.meeting_id}`)}
          style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}
        >
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{r.meeting_title || 'Recording'}</Text>
          <Text style={{ color: theme.gold, fontSize: 11, marginTop: 4 }}>
            Status: {r.status} · Duration: {r.duration_seconds ? `${Math.round(r.duration_seconds / 60)}m` : '—'}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  card: { borderRadius: 16, padding: 14, borderWidth: 1 },
});
