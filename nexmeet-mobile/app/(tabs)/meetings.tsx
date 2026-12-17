import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { meetingsApi } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../src/theme/colors';

export default function MeetingsTab() {
  const router = useRouter();
  const { activeWorkspaceId, themeMode } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;
  const [meetings, setMeetings] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data } = await meetingsApi.list(activeWorkspaceId);
      setMeetings(Array.isArray(data) ? data : []);
    } catch {
      setMeetings([]);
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
      <TouchableOpacity
        onPress={() => router.push('/meetings/new')}
        style={[styles.newBtn, { backgroundColor: theme.gold }]}
      >
        <Text style={{ color: '#080705', fontWeight: '700', fontSize: 14 }}>+ Create Online or In-Person Meeting</Text>
      </TouchableOpacity>

      {meetings.length === 0 ? (
        <Text style={{ color: theme.textMuted, fontSize: 13 }}>No meetings found in this context.</Text>
      ) : (
        meetings.map((m) => (
          <TouchableOpacity
            key={m.id}
            onPress={() => router.push(`/meetings/${m.id}`)}
            style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}
          >
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15 }}>{m.title}</Text>
            <Text style={{ color: theme.gold, fontSize: 11, marginTop: 4 }}>
              {m.provider} · {m.visibility} · {m.status}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
              {new Date(m.created_at).toLocaleString()}
            </Text>
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  newBtn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  card: { borderRadius: 16, padding: 14, borderWidth: 1 },
});
