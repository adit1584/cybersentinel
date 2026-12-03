import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';

export function useAuth() {
  const query = useQuery({
    queryKey: ['me'],
    queryFn: () => api('/auth/me').then((r) => r.user),
    retry: false,
    staleTime: 60_000,
  });
  return { user: query.data, loading: query.isPending, error: query.error };
}
