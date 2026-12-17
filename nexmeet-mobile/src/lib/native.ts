import * as Calendar from 'expo-calendar';
import * as Device from 'expo-device';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { mobileApi } from './api';

export interface BiometricCapability {
  supported: boolean;
  enrolled: boolean;
  biometricType: 'fingerprint' | 'face' | 'none';
  label: string;
}

export async function getBiometricCapability(): Promise<BiometricCapability> {
  if (Platform.OS === 'web') {
    return {
      supported: false,
      enrolled: false,
      biometricType: 'none',
      label: 'Biometric authentication unavailable',
    };
  }
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  if (!hasHardware) {
    return {
      supported: false,
      enrolled: false,
      biometricType: 'none',
      label: 'Biometric authentication unavailable',
    };
  }
  const [enrolled, types] = await Promise.all([
    LocalAuthentication.isEnrolledAsync(),
    LocalAuthentication.supportedAuthenticationTypesAsync(),
  ]);
  const hasFace = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
  const hasFingerprint = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);

  if (Platform.OS === 'ios') {
    if (hasFace) {
      return { supported: true, enrolled, biometricType: 'face', label: 'Face ID Unlock' };
    }
    if (hasFingerprint) {
      return { supported: true, enrolled, biometricType: 'fingerprint', label: 'Touch ID Unlock' };
    }
  } else if (hasFingerprint) {
    return { supported: true, enrolled, biometricType: 'fingerprint', label: 'Fingerprint Unlock' };
  } else if (hasFace) {
    return { supported: true, enrolled, biometricType: 'face', label: 'Face ID Unlock' };
  }

  return {
    supported: false,
    enrolled: false,
    biometricType: 'none',
    label: 'Biometric authentication unavailable',
  };
}

export async function authenticateWithBiometrics(
  promptMessage = 'Unlock NEXMEET'
): Promise<{ ok: boolean; error?: string }> {
  if (Platform.OS === 'web') return { ok: false, error: 'Biometric authentication unavailable on web.' };
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  if (!hasHardware) {
    return { ok: false, error: 'Biometric authentication unavailable on this device.' };
  }
  const isEnrolled = await LocalAuthentication.isEnrolledAsync();
  if (!isEnrolled) {
    return { ok: false, error: 'No biometrics enrolled on this device. Please enroll in device settings.' };
  }
  const res = await LocalAuthentication.authenticateAsync({
    promptMessage,
    fallbackLabel: 'Use Password',
    cancelLabel: 'Cancel',
  });
  return { ok: res.success, error: res.success ? undefined : 'Biometric authentication cancelled or failed.' };
}

export async function registerForPushNotifications(): Promise<string | null> {
  if (!Device.isDevice || Platform.OS === 'web') return null;
  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return null;

  const tokenData = await Notifications.getExpoPushTokenAsync();
  const token = tokenData.data;
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  await mobileApi.registerPushToken(platform, token, Device.modelName || undefined).catch(() => {});
  return token;
}

export async function addMeetingToDeviceCalendar(title: string, notes: string, startDate: Date): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const { status } = await Calendar.requestCalendarPermissionsAsync();
  if (status !== 'granted') return false;
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const writable = calendars.find((c) => c.allowsModifications) || calendars[0];
  if (!writable) return false;
  await Calendar.createEventAsync(writable.id, {
    title,
    notes,
    startDate,
    endDate: new Date(startDate.getTime() + 45 * 60 * 1000),
  });
  return true;
}
