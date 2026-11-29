import { PostgrestClient } from '@supabase/postgrest-js';
import { supabase } from './supabase';

export const pointsApiUrl = import.meta.env.VITE_NEON_POINTS_API_URL?.trim();

export function pointsDatabaseFor(userId: string | undefined) {
  const authClient = supabase;
  if (!userId || !authClient) return null;
  if (!pointsApiUrl) return authClient.schema('public');

  const endpoint = new URL(pointsApiUrl);
  if (endpoint.protocol !== 'https:' || !endpoint.hostname.endsWith('.neon.tech')) {
    throw new Error('Invalid Neon wallet endpoint');
  }
  return new PostgrestClient(pointsApiUrl, {
    fetch: async (url, init) => {
      const { data: { session }, error } = await authClient.auth.getSession();
      if (error || session?.user.id !== userId) throw new Error('Player session changed');
      const headers = new Headers(init?.headers);
      headers.set('Authorization', `Bearer ${session.access_token}`);
      return fetch(url, { ...init, headers, redirect: 'error' });
    },
  });
}
