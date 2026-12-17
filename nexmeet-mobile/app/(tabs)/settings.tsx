import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Switch, Alert, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  authenticateWithBiometrics,
  BiometricCapability,
  getBiometricCapability,
} from '../../src/lib/native';
import { KEYS, secureDelete, secureGet, secureSet } from '../../src/lib/storage';
import { useAuthStore } from '../../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../../src/theme/colors';

export default function SettingsTab() {
  const router = useRouter();
  const { user, themeMode, setThemeMode, logout, logoutAll } = useAuthStore();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;

  const [capability, setCapability] = useState<BiometricCapability>({
    supported: false,
    enrolled: false,
    biometricType: 'none',
    label: 'Fingerprint / Biometric Unlock',
  });
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDisableWeb, setConfirmDisableWeb] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [cap, saved] = await Promise.all([
        getBiometricCapability(),
        secureGet(KEYS.BIOMETRIC_ENABLED),
      ]);
      if (!active) return;
      setCapability(cap);
      setBiometricEnabled(saved === 'true' && cap.supported && cap.enrolled);
    })();
    return () => {
      active = false;
    };
  }, []);

  async function confirmAndDisable() {
    setBusy(true);
    try {
      await secureDelete(KEYS.BIOMETRIC_ENABLED);
      setBiometricEnabled(false);
      setConfirmDisableWeb(false);
      setStatusMsg({ kind: 'success', text: 'Biometric unlock disabled. Email and password sign-in remains active.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleBiometric(nextValue: boolean) {
    setStatusMsg(null);
    if (busy) return;

    if (!nextValue) {
      if (Platform.OS === 'web') {
        setConfirmDisableWeb(true);
        return;
      }
      Alert.alert(
        'Disable Biometric Unlock',
        'Are you sure you want to disable biometric unlock? You can still sign in with your email and password.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Disable', style: 'destructive', onPress: () => void confirmAndDisable() },
        ]
      );
      return;
    }

    if (!capability.supported) {
      setStatusMsg({ kind: 'error', text: 'Biometric authentication unavailable on this device.' });
      return;
    }
    if (!capability.enrolled) {
      setStatusMsg({
        kind: 'error',
        text: 'No biometrics enrolled on this device. Please add a fingerprint or Face ID in device settings first.',
      });
      return;
    }

    setBusy(true);
    try {
      const auth = await authenticateWithBiometrics(`Authenticate to enable ${capability.label}`);
      if (!auth.ok) {
        setBiometricEnabled(false);
        setStatusMsg({ kind: 'error', text: auth.error || 'Biometric authentication cancelled.' });
        return;
      }
      await secureSet(KEYS.BIOMETRIC_ENABLED, 'true');
      setBiometricEnabled(true);
      setStatusMsg({ kind: 'success', text: `${capability.label} enabled.` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={styles.container}>
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted }]}>
        <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{user?.name}</Text>
        <Text style={{ color: theme.textMuted, fontSize: 13 }}>{user?.email}</Text>
        <Text style={{ color: theme.gold, fontSize: 11, marginTop: 4 }}>
          Role: {user?.role} · Language: {user?.preferred_language}
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.borderMuted, gap: 10 }]}>
        <Text style={{ color: theme.goldSoft, fontSize: 12, fontWeight: '800', letterSpacing: 0.6 }}>
          SECURITY & PRIVACY
        </Text>

        <View style={styles.bioRow}>
          <View style={[styles.iconBadge, { backgroundColor: theme.cardElevated, borderColor: theme.border }]}>
            <Ionicons
              name={capability.biometricType === 'face' ? 'scan-outline' : 'finger-print-outline'}
              size={22}
              color={capability.supported ? theme.gold : theme.textMuted}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700' }}>
              {capability.label}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
              Securely unlock NEXMEET using your device biometrics.
            </Text>
          </View>
          <Switch
            value={biometricEnabled}
            onValueChange={handleToggleBiometric}
            disabled={!capability.supported || busy}
            trackColor={{ false: theme.borderMuted, true: theme.gold }}
            thumbColor={biometricEnabled ? (themeMode === 'light' ? '#FFFFFF' : '#080705') : theme.textMuted}
          />
        </View>

        {confirmDisableWeb && (
          <View style={[styles.confirmBox, { backgroundColor: theme.cardElevated, borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
              Disable biometric unlock? Normal email/password sign-in will remain active.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <TouchableOpacity
                onPress={() => setConfirmDisableWeb(false)}
                style={[styles.smallBtn, { borderColor: theme.borderMuted }]}
              >
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void confirmAndDisable()}
                style={[styles.smallBtn, { borderColor: theme.danger }]}
              >
                <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '700' }}>Disable</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {!!statusMsg && (
          <Text
            style={{
              color: statusMsg.kind === 'success' ? theme.success : theme.danger,
              fontSize: 12,
              fontWeight: '600',
            }}
          >
            {statusMsg.text}
          </Text>
        )}
      </View>

      <TouchableOpacity
        onPress={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')}
        style={[styles.btnOutline, { borderColor: theme.border }]}
      >
        <Text style={{ color: theme.goldSoft, fontWeight: '600' }}>
          Theme: {themeMode === 'dark' ? 'Matte Black (Switch to Light)' : 'Light (Switch to Matte Black)'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={async () => {
          await logout();
          router.replace('/(auth)/login');
        }}
        style={[styles.btnOutline, { borderColor: theme.borderMuted }]}
      >
        <Text style={{ color: theme.text, fontWeight: '600' }}>Sign Out (This Device)</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={async () => {
          await logoutAll();
          router.replace('/(auth)/login');
        }}
        style={[styles.btnOutline, { borderColor: theme.danger }]}
      >
        <Text style={{ color: theme.danger, fontWeight: '700' }}>Revoke All Sessions (Logout Everywhere)</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  card: { borderRadius: 16, padding: 16, borderWidth: 1 },
  bioRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBox: { borderRadius: 12, padding: 12, borderWidth: 1 },
  smallBtn: { borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12, borderWidth: 1 },
  btnOutline: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, borderWidth: 1, alignItems: 'center' },
});
