'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { usersApi } from '@/lib/api';

export function useAuth() {
  const { user, isAuthenticated, setUser, logout } = useAuthStore();
  const router = useRouter();

  const refreshUser = async () => {
    try {
      const { data } = await usersApi.me();
      setUser(data);
    } catch {
      logout();
      router.push('/login');
    }
  };

  return { user, isAuthenticated, logout, refreshUser };
}

export function useRequireAuth() {
  const { isAuthenticated, hasHydrated } = useAuthStore();
  const router = useRouter();

  useEffect(() => {
    if (!hasHydrated) return;
    const hasToken = typeof window !== 'undefined' && Boolean(localStorage.getItem('access_token'));
    if (!isAuthenticated && !hasToken) {
      router.push('/login');
    }
  }, [hasHydrated, isAuthenticated, router]);

  return useAuthStore();
}
