import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { invitationsApi } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME } from '../../src/theme/colors';

export default function AcceptInvitationScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const { user, refreshWorkspaces, setActiveWorkspace } = useAuthStore();
  const [preview, setPreview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    invitationsApi
      .preview(token)
      .then((res) => setPreview(res.data))
      .catch((err) => setError(err?.response?.data?.detail || 'Invalid or expired invitation'))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleAccept() {
    if (!token) return;
    try {
      const { data } = await invitationsApi.accept(token);
      await refreshWorkspaces();
      await setActiveWorkspace(data.workspace_id);
      router.replace('/(tabs)');
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not accept invitation');
    }
  }

  return (
    <View style={styles.container}>
      {loading ? (
        <ActivityIndicator color={DARK_THEME.gold} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <View style={styles.card}>
          <Text style={styles.tag}>WORKSPACE INVITATION</Text>
          <Text style={styles.title}>{preview?.workspace_name}</Text>
          <Text style={styles.meta}>
            {preview?.member_count} members · Role: {preview?.assigned_role}
          </Text>
          {user ? (
            <TouchableOpacity style={styles.btn} onPress={handleAccept}>
              <Text style={styles.btnText}>Accept Invitation & Join</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.btn} onPress={() => router.replace('/(auth)/login')}>
              <Text style={styles.btnText}>Sign In to Accept</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DARK_THEME.bg, justifyContent: 'center', padding: 24 },
  card: { backgroundColor: DARK_THEME.card, borderRadius: 20, padding: 22, borderWidth: 1, borderColor: DARK_THEME.border, gap: 10 },
  tag: { color: DARK_THEME.gold, fontSize: 11, fontWeight: '700' },
  title: { color: '#FFF', fontSize: 22, fontWeight: '800' },
  meta: { color: DARK_THEME.textMuted, fontSize: 13 },
  error: { color: DARK_THEME.danger, textAlign: 'center', fontSize: 14 },
  btn: { backgroundColor: DARK_THEME.gold, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  btnText: { color: '#080705', fontWeight: '700' },
});
