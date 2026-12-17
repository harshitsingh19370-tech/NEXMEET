import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { superAdminApi } from '../src/lib/api';
import { DARK_THEME } from '../src/theme/colors';

export default function SuperAdminMobileScreen() {
  const [dashboard, setDashboard] = useState<any>(null);
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [dRes, wRes] = await Promise.all([superAdminApi.dashboard(), superAdminApi.workspaces()]);
      setDashboard(dRes.data);
      setWorkspaces(Array.isArray(wRes.data) ? wRes.data : []);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Super Admin privileges required.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={{ color: DARK_THEME.danger, fontWeight: '700' }}>{error}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: DARK_THEME.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {dashboard && (
        <View style={styles.card}>
          <Text style={{ color: DARK_THEME.gold, fontWeight: '700', fontSize: 12 }}>PLATFORM METRICS</Text>
          <Text style={{ color: '#FFF', marginTop: 4 }}>
            Users: {dashboard.total_registered_users} · Workspaces: {dashboard.total_workspaces} · Meetings: {dashboard.total_meetings}
          </Text>
        </View>
      )}
      {workspaces.map((ws) => (
        <View key={ws.id} style={styles.card}>
          <Text style={{ color: '#FFF', fontWeight: '700' }}>{ws.name}</Text>
          <Text style={{ color: DARK_THEME.gold, fontSize: 11 }}>{ws.plan} · {ws.status} · {ws.member_count} members</Text>
          <TouchableOpacity
            onPress={async () => {
              await superAdminApi.updateWorkspaceStatus(ws.id, ws.status === 'active' ? 'suspended' : 'active');
              await load();
            }}
            style={styles.btn}
          >
            <Text style={{ color: '#080705', fontWeight: '700', fontSize: 12 }}>
              {ws.status === 'active' ? 'Suspend' : 'Reactivate'}
            </Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: DARK_THEME.bg, justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: { backgroundColor: DARK_THEME.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: DARK_THEME.borderMuted, gap: 4 },
  btn: { backgroundColor: DARK_THEME.gold, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12, alignSelf: 'flex-start', marginTop: 6 },
});
