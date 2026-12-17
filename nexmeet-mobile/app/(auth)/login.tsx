import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { authApi, usersApi } from '../../src/lib/api';
import {
  authenticateWithBiometrics,
  BiometricCapability,
  getBiometricCapability,
} from '../../src/lib/native';
import { KEYS, secureDelete, secureGet } from '../../src/lib/storage';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME } from '../../src/theme/colors';

export default function LoginScreen() {
  const router = useRouter();
  const { setSession, hydrate } = useAuthStore();
  const [mode, setMode] = useState<'personal' | 'team'>('personal');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needsMfa, setNeedsMfa] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [biometricReady, setBiometricReady] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Unlock with Biometrics');

  useEffect(() => {
    let active = true;
    (async () => {
      const [cap, enabled]: [BiometricCapability, string | null] = await Promise.all([
        getBiometricCapability(),
        secureGet(KEYS.BIOMETRIC_ENABLED),
      ]);
      if (!active) return;
      const canUse = enabled === 'true' && cap.supported && cap.enrolled;
      setBiometricReady(canUse);
      if (canUse) {
        setBiometricLabel(`Unlock with ${cap.label.replace(' Unlock', '')}`);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin() {
    setError('');
    setLoading(true);
    try {
      const { data } = await authApi.login({
        email: email.trim(),
        password,
        ...(totpCode.trim() ? { totp_code: totpCode.trim() } : {}),
      });
      const userObj = data.user || (await usersApi.me()).data;
      await setSession(data.access_token, data.refresh_token, userObj, mode);
      if (userObj.role === 'SUPER_ADMIN') {
        router.replace('/super-admin');
      } else {
        router.replace('/(tabs)');
      }
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d: any) => d?.msg || '').join(', ')
        : typeof detail === 'string'
        ? detail
        : 'Invalid credentials.';
      if (msg.includes('MFA_REQUIRED')) {
        setNeedsMfa(true);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleBiometricUnlock() {
    setError('');
    const [tok, refreshTok] = await Promise.all([
      secureGet(KEYS.ACCESS_TOKEN),
      secureGet(KEYS.REFRESH_TOKEN),
    ]);
    if (!tok && !refreshTok) {
      setError('Sign in with your email and password first to use biometric unlock.');
      return;
    }
    const res = await authenticateWithBiometrics(biometricLabel);
    if (!res.ok) {
      setError(res.error || 'Biometric authentication failed. Please sign in with password.');
      return;
    }
    setLoading(true);
    try {
      await hydrate();
      const authedUser = useAuthStore.getState().user;
      if (!authedUser) {
        await secureDelete(KEYS.ACCESS_TOKEN);
        await secureDelete(KEYS.REFRESH_TOKEN);
        setError('Session expired or revoked. Please sign in with your email and password.');
        return;
      }
      if (authedUser.role === 'SUPER_ADMIN') {
        router.replace('/super-admin');
      } else {
        router.replace('/(tabs)');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.brand}>NEXMEET</Text>
      <Text style={styles.subtitle}>Choose Personal or Team experience</Text>

      <View style={styles.modeRow}>
        <TouchableOpacity
          onPress={() => setMode('personal')}
          style={[styles.modeCard, mode === 'personal' && styles.modeCardActive]}
        >
          <Text style={styles.modeTag}>OPTION A</Text>
          <Text style={styles.modeTitle}>Personal Account</Text>
          <Text style={styles.modeDesc}>Private meetings, recordings & AI Copilot.</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setMode('team')}
          style={[styles.modeCard, mode === 'team' && styles.modeCardActive]}
        >
          <Text style={styles.modeTag}>OPTION B</Text>
          <Text style={styles.modeTitle}>Workspace / Team</Text>
          <Text style={styles.modeDesc}>Create or join teams & collaborate.</Text>
        </TouchableOpacity>
      </View>

      {!!error && <Text style={styles.errorText}>{error}</Text>}

      <View style={styles.form}>
        <Text style={styles.label}>Email or Login ID</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          placeholder="you@company.com or Login ID"
          placeholderTextColor="#64748B"
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••••"
          placeholderTextColor="#64748B"
        />

        {needsMfa && (
          <>
            <Text style={styles.label}>Super Admin TOTP / Recovery Code</Text>
            <TextInput
              style={styles.input}
              value={totpCode}
              onChangeText={setTotpCode}
              placeholder="6-digit TOTP or recovery code"
              placeholderTextColor="#64748B"
            />
          </>
        )}

        <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#080705" />
          ) : (
            <Text style={styles.primaryBtnText}>
              {mode === 'personal' ? 'Continue as Personal User' : 'Continue with Team'}
            </Text>
          )}
        </TouchableOpacity>

        {biometricReady && (
          <TouchableOpacity style={styles.secondaryBtn} onPress={handleBiometricUnlock} disabled={loading}>
            <Text style={styles.secondaryBtnText}>{biometricLabel}</Text>
          </TouchableOpacity>
        )}

        <View style={styles.footerRow}>
          <Link href="/(auth)/register" style={styles.link}>
            Create New Account
          </Link>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: DARK_THEME.bg, padding: 24, justifyContent: 'center' },
  brand: { fontSize: 28, fontWeight: '800', color: DARK_THEME.goldSoft, textAlign: 'center', letterSpacing: 2 },
  subtitle: { fontSize: 13, color: DARK_THEME.textMuted, textAlign: 'center', marginTop: 4, marginBottom: 20 },
  modeRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  modeCard: {
    flex: 1,
    backgroundColor: DARK_THEME.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: DARK_THEME.borderMuted,
  },
  modeCardActive: { borderColor: DARK_THEME.gold, backgroundColor: 'rgba(212, 175, 55, 0.12)' },
  modeTag: { fontSize: 10, fontWeight: '700', color: DARK_THEME.gold },
  modeTitle: { fontSize: 14, fontWeight: '700', color: '#FFF', marginTop: 4 },
  modeDesc: { fontSize: 11, color: DARK_THEME.textMuted, marginTop: 4 },
  errorText: { color: DARK_THEME.danger, fontSize: 12, marginBottom: 12, textAlign: 'center' },
  form: { gap: 10 },
  label: { fontSize: 12, color: '#CBD5E1', fontWeight: '600' },
  input: {
    backgroundColor: DARK_THEME.card,
    borderWidth: 1,
    borderColor: DARK_THEME.borderMuted,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FFF',
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: DARK_THEME.gold,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#080705', fontWeight: '700', fontSize: 14 },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  secondaryBtnText: { color: DARK_THEME.goldSoft, fontWeight: '600', fontSize: 13 },
  footerRow: { marginTop: 14, alignItems: 'center' },
  link: { color: DARK_THEME.gold, fontSize: 13, fontWeight: '600' },
});
