import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { personalApi, workspacesApi } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../src/theme/colors';

export default function DashboardTab() {
  const router = useRouter();
  const { user, workspaces, activeWorkspaceId, setActiveWorkspace, themeMode } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || null;

  const [personalDash, setPersonalDash] = useState<any>(null);
  const [wsDash, setWsDash] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    try {
      if (activeWorkspaceId) {
        const { data } = await workspacesApi.dashboard(activeWorkspaceId);
        setWsDash(data);
        setPersonalDash(null);
      } else {
        const { data } = await personalApi.dashboard();
        setPersonalDash(data);
        setWsDash(null);
      }
    } catch {
      // handled gracefully
    } finally {
      setRefreshing(false);
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const recentMeetings = activeWorkspace ? wsDash?.recent_meetings || [] : personalDash?.recent_meetings || [];
  const pendingTasks = activeWorkspace ? wsDash?.pending_tasks || [] : personalDash?.pending_tasks || [];
  const notifications = personalDash?.notifications || [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} tintColor={theme.gold} />}
    >
      {/* Workspace Switcher Banner */}
      <TouchableOpacity
        onPress={() => setSwitcherOpen(true)}
        style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}
      >
        <Text style={{ fontSize: 10, fontWeight: '700', color: theme.gold }}>
          {activeWorkspace ? `${activeWorkspace.my_role} · ${activeWorkspace.plan}` : 'PERSONAL ACCOUNT'}
        </Text>
        <Text style={{ fontSize: 18, fontWeight: '800', color: theme.text, marginTop: 2 }}>
          {activeWorkspace ? activeWorkspace.name : `${user?.name || 'My'} Personal Space`}
        </Text>
        <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 4 }}>
          Tap to switch between Personal Account and {workspaces.length} joined workspace(s)
        </Text>
      </TouchableOpacity>

      {/* Quick Actions */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={() => router.push('/meetings/new')}
          style={[styles.actionBtn, { backgroundColor: theme.gold }]}
        >
          <Text style={{ color: '#080705', fontWeight: '700', fontSize: 13 }}>+ New Meeting</Text>
        </TouchableOpacity>

        {activeWorkspace ? (
          <>
            <TouchableOpacity
              onPress={() => router.push(`/workspaces/${activeWorkspace.id}/chat`)}
              style={[styles.actionBtnOutline, { borderColor: theme.border }]}
            >
              <Text style={{ color: theme.goldSoft, fontWeight: '600', fontSize: 13 }}>Team Chat</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push(`/workspaces/${activeWorkspace.id}/team`)}
              style={[styles.actionBtnOutline, { borderColor: theme.border }]}
            >
              <Text style={{ color: theme.goldSoft, fontWeight: '600', fontSize: 13 }}>Team</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/discover')}
            style={[styles.actionBtnOutline, { borderColor: theme.border }]}
          >
            <Text style={{ color: theme.goldSoft, fontWeight: '600', fontSize: 13 }}>Discover Teams</Text>
          </TouchableOpacity>
        )}
      </View>

      {user?.role === 'SUPER_ADMIN' && (
        <TouchableOpacity
          onPress={() => router.push('/super-admin')}
          style={[styles.card, { backgroundColor: theme.cardElevated, borderColor: theme.gold }]}
        >
          <Text style={{ color: theme.gold, fontWeight: '700', fontSize: 13 }}>Open Super Admin Portal →</Text>
        </TouchableOpacity>
      )}

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={[styles.statBox, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>Meetings</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text }}>
            {activeWorkspace ? recentMeetings.length : personalDash?.total_personal_meetings ?? 0}
          </Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>Pending Tasks</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: theme.gold }}>{pendingTasks.length}</Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>Workspaces</Text>
          <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text }}>{workspaces.length}</Text>
        </View>
      </View>

      {/* Recent Meetings */}
      <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent Meetings</Text>
      {recentMeetings.length === 0 ? (
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>No meetings yet. Tap + New Meeting to start.</Text>
      ) : (
        recentMeetings.map((m: any) => (
          <TouchableOpacity
            key={m.id}
            onPress={() => router.push(`/meetings/${m.id}`)}
            style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}
          >
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{m.title}</Text>
            <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 4 }}>
              {m.provider} · {m.status} · {new Date(m.created_at).toLocaleDateString()}
            </Text>
          </TouchableOpacity>
        ))
      )}

      {/* Pending Tasks */}
      {pendingTasks.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Pending Tasks</Text>
          {pendingTasks.slice(0, 5).map((t: any) => (
            <View key={t.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
              <Text style={{ color: theme.text, fontWeight: '600', fontSize: 13 }}>{t.title}</Text>
              <Text style={{ color: theme.gold, fontSize: 11, marginTop: 3 }}>Priority: {t.priority}</Text>
            </View>
          ))}
        </>
      )}

      {/* Notifications */}
      {notifications.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Notifications</Text>
          {notifications.slice(0, 4).map((n: any) => (
            <View key={n.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
              <Text style={{ color: theme.goldSoft, fontWeight: '700', fontSize: 13 }}>{n.title}</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>{n.body}</Text>
            </View>
          ))}
        </>
      )}

      {/* Workspace Switcher Modal */}
      <Modal visible={switcherOpen} transparent animationType="slide" onRequestClose={() => setSwitcherOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text, marginBottom: 12 }}>
              Switch Account Context
            </Text>
            <TouchableOpacity
              onPress={async () => {
                await setActiveWorkspace(null);
                setSwitcherOpen(false);
              }}
              style={[styles.switchRow, !activeWorkspaceId && { borderColor: theme.gold }]}
            >
              <Text style={{ color: theme.text, fontWeight: '700' }}>Personal Account</Text>
              <Text style={{ color: theme.textMuted, fontSize: 11 }}>Private meetings & recordings</Text>
            </TouchableOpacity>
            {workspaces.map((ws) => (
              <TouchableOpacity
                key={ws.id}
                onPress={async () => {
                  await setActiveWorkspace(ws.id);
                  setSwitcherOpen(false);
                }}
                style={[styles.switchRow, activeWorkspaceId === ws.id && { borderColor: theme.gold }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700' }}>{ws.name}</Text>
                <Text style={{ color: theme.gold, fontSize: 11 }}>
                  {ws.my_role} · {ws.member_count} members · {ws.plan}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => setSwitcherOpen(false)} style={{ marginTop: 10, alignItems: 'center' }}>
              <Text style={{ color: theme.textMuted, fontWeight: '600' }}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  card: { borderRadius: 16, padding: 14, borderWidth: 1 },
  actionsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtn: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11 },
  actionBtnOutline: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, borderWidth: 1 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBox: { flex: 1, borderRadius: 14, padding: 12, borderWidth: 1 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 6 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, borderWidth: 1, gap: 8 },
  switchRow: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
});
