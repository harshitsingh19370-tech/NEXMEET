import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Share } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { workspacesApi } from '../../../src/lib/api';
import { useAuthStore } from '../../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../../src/theme/colors';

export default function WorkspaceTeamScreen() {
  const { id: workspaceId } = useLocalSearchParams<{ id: string }>();
  const { themeMode } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;

  const [members, setMembers] = useState<any[]>([]);
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  const [sub, setSub] = useState<any>(null);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    const [mRes, sRes, jrRes] = await Promise.all([
      workspacesApi.members(workspaceId),
      workspacesApi.getSubscription(workspaceId),
      workspacesApi.joinRequests(workspaceId).catch(() => ({ data: [] })),
    ]);
    setMembers(Array.isArray(mRes.data) ? mRes.data : []);
    setSub(sRes.data);
    setJoinRequests(Array.isArray(jrRes.data) ? jrRes.data : []);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleInvite() {
    if (!workspaceId) return;
    const { data } = await workspacesApi.createInvitation(workspaceId, { role: 'TEAM_MEMBER' });
    await Share.share({ message: `Join our NEXMEET workspace: nexmeet://invite/${data.token}` });
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {sub && (
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={{ color: theme.gold, fontWeight: '700', fontSize: 12 }}>{sub.plan_code} PLAN</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 3 }}>
            Members: {members.length}/{sub.limits?.max_members} · Meeting mins/mo: {sub.limits?.monthly_meeting_minutes}
          </Text>
        </View>
      )}

      <TouchableOpacity onPress={handleInvite} style={[styles.btn, { backgroundColor: theme.gold }]}>
        <Text style={{ color: '#080705', fontWeight: '700' }}>Share Team Invitation Link</Text>
      </TouchableOpacity>

      {joinRequests.length > 0 && (
        <>
          <Text style={{ color: theme.text, fontWeight: '700' }}>Pending Join Requests ({joinRequests.length})</Text>
          {joinRequests.map((req) => (
            <View key={req.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>{req.name}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <TouchableOpacity
                  onPress={async () => {
                    await workspacesApi.reviewJoinRequest(workspaceId!, req.id, 'approve');
                    await load();
                  }}
                  style={[styles.smallBtn, { backgroundColor: theme.success }]}
                >
                  <Text style={{ color: '#080705', fontWeight: '700', fontSize: 12 }}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={async () => {
                    await workspacesApi.reviewJoinRequest(workspaceId!, req.id, 'reject');
                    await load();
                  }}
                  style={[styles.smallBtn, { backgroundColor: theme.danger }]}
                >
                  <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 12 }}>Reject</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      )}

      <Text style={{ color: theme.text, fontWeight: '700' }}>Members ({members.length})</Text>
      {members.map((m) => (
        <View key={m.user_id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>{m.name}</Text>
          <Text style={{ color: theme.gold, fontSize: 11 }}>{m.role} · {m.email}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, padding: 14, borderWidth: 1 },
  btn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  smallBtn: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
});
