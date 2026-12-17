import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import { useAuthStore } from '../src/store/useAuthStore';
import { DARK_THEME, LIGHT_THEME } from '../src/theme/colors';
import { registerForPushNotifications } from '../src/lib/native';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const { user, hydrated, hydrate, themeMode } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();
  const theme = themeMode === 'light' ? LIGHT_THEME : DARK_THEME;

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    const inAuthGroup = segments[0] === '(auth)';
    const inInvite = segments[0] === 'invite';

    if (!user && !inAuthGroup && !inInvite) {
      router.replace('/(auth)/login');
    } else if (user && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [hydrated, user, segments, router]);

  useEffect(() => {
    if (hydrated) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [hydrated]);

  useEffect(() => {
    if (user) {
      registerForPushNotifications().catch(() => {});
    }
  }, [user]);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, backgroundColor: DARK_THEME.bg, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <Image
          source={require('../assets/images/splash-icon.png')}
          style={{ width: 112, height: 112, marginBottom: 18 }}
          resizeMode="contain"
        />
        <Text style={{ color: DARK_THEME.goldSoft, fontSize: 28, fontWeight: '800', letterSpacing: 4 }}>
          NEXMEET
        </Text>
        <Text style={{ color: DARK_THEME.textMuted, fontSize: 12, marginTop: 6, marginBottom: 24, letterSpacing: 1 }}>
          AI Meeting Companion
        </Text>
        <ActivityIndicator size="small" color={DARK_THEME.gold} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={themeMode === 'light' ? 'dark' : 'light'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.card },
          headerTintColor: theme.goldSoft,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: theme.bg },
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="meetings/new" options={{ title: 'New Meeting' }} />
        <Stack.Screen name="meetings/[id]" options={{ title: 'Meeting Workspace' }} />
        <Stack.Screen name="workspaces/[id]/team" options={{ title: 'Team Management' }} />
        <Stack.Screen name="workspaces/[id]/chat" options={{ title: 'Team Chat' }} />
        <Stack.Screen name="invite/[token]" options={{ title: 'Workspace Invitation' }} />
        <Stack.Screen name="super-admin" options={{ title: 'Super Admin Portal' }} />
      </Stack>
    </>
  );
}
