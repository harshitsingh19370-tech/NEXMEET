import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { authApi } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME } from '../../src/theme/colors';

export default function RegisterScreen() {
  const router = useRouter();
  const { setSession } = useAuthStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleRegister() {
    setError('');
    setLoading(true);
    try {
      await authApi.register({
        name: name.trim(),
        email: email.trim(),
        password,
        preferred_language: preferredLanguage,
      });
      const { data } = await authApi.login({ email: email.trim(), password });
      await setSession(data.access_token, data.refresh_token, data.user, 'personal');
      router.replace('/(tabs)');
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Create NEXMEET Account</Text>
      <Text style={styles.subtitle}>One account for Personal Meetings & Team Workspaces</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}

      <Text style={styles.label}>Full Name</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor="#64748B" />

      <Text style={styles.label}>Email</Text>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="you@company.com"
        placeholderTextColor="#64748B"
      />

      <Text style={styles.label}>Password</Text>
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        placeholder="Minimum 8 characters"
        placeholderTextColor="#64748B"
      />

      <Text style={styles.label}>Preferred Language (en, hi, gu, ta, ...)</Text>
      <TextInput style={styles.input} value={preferredLanguage} onChangeText={setPreferredLanguage} autoCapitalize="none" />

      <TouchableOpacity style={styles.btn} onPress={handleRegister} disabled={loading}>
        {loading ? <ActivityIndicator color="#080705" /> : <Text style={styles.btnText}>Create Account</Text>}
      </TouchableOpacity>

      <Link href="/(auth)/login" style={styles.link}>
        Already have an account? Sign In
      </Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: DARK_THEME.bg, padding: 24, justifyContent: 'center', gap: 10 },
  title: { fontSize: 24, fontWeight: '800', color: '#FFF', textAlign: 'center' },
  subtitle: { fontSize: 12, color: DARK_THEME.textMuted, textAlign: 'center', marginBottom: 14 },
  error: { color: DARK_THEME.danger, fontSize: 12, textAlign: 'center' },
  label: { fontSize: 12, color: '#CBD5E1', fontWeight: '600' },
  input: {
    backgroundColor: DARK_THEME.card,
    borderWidth: 1,
    borderColor: DARK_THEME.borderMuted,
    borderRadius: 12,
    padding: 12,
    color: '#FFF',
  },
  btn: { backgroundColor: DARK_THEME.gold, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  btnText: { color: '#080705', fontWeight: '700' },
  link: { color: DARK_THEME.goldSoft, textAlign: 'center', marginTop: 12, fontSize: 13 },
});
