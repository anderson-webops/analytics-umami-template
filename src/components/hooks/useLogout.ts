import { useToast } from '@umami/react-zen';
import { removeClientAuthToken } from '@/lib/client';
import { setUser } from '@/store/app';
import { useApi } from './useApi';
import { useMessages } from './useMessages';

export function useLogout() {
  const { get, post } = useApi();
  const { t, messages } = useMessages();
  const { toast } = useToast();

  return async () => {
    try {
      const { confirmationToken } = await get('/auth/logout');
      await post('/auth/logout', { confirmationToken });
    } catch (error) {
      if ((error as { status?: number }).status !== 401) {
        toast(t(messages.error));
        return;
      }
    }

    removeClientAuthToken();
    setUser(null);
    window.location.href = `${process.env.basePath || ''}/login`;
  };
}
