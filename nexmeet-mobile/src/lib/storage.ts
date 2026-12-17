import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const memFallback: Record<string, string> = {};

export async function secureSet(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    else memFallback[key] = value;
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function secureGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
    return memFallback[key] ?? null;
  }
  return SecureStore.getItemAsync(key);
}

export async function secureDelete(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    else delete memFallback[key];
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export const KEYS = {
  ACCESS_TOKEN: 'nexmeet_access_token',
  REFRESH_TOKEN: 'nexmeet_refresh_token',
  ACTIVE_WORKSPACE_ID: 'nexmeet_active_workspace_id',
  EXPERIENCE_MODE: 'nexmeet_experience_mode',
  BIOMETRIC_ENABLED: 'nexmeet_biometric_enabled',
  THEME_MODE: 'nexmeet_theme_mode',
};
