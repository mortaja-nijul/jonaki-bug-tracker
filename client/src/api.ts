import { useCallback, useEffect, useState } from 'react';
import { transport } from './transport';

/** Called when the login has ended, so the app can show the login page. */
export const session = { ended: () => {} };

async function send<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let answer;
  try { answer = await transport(method, path, body); } catch { throw new Error('Could not reach Jonaki. Check your connection and try again.'); }
  if (answer.status === 401 && !path.startsWith('/auth')) session.ended();
  if (answer.status >= 400) throw new Error(answer.body.error ?? 'Something went wrong. Try again.');
  return answer.body;
}
export const api = {
  get: <T = any>(path: string) => send<T>('GET', path),
  post: <T = any>(path: string, body: unknown = {}) => send<T>('POST', path, body),
  patch: <T = any>(path: string, body: unknown) => send<T>('PATCH', path, body),
  remove: <T = any>(path: string) => send<T>('DELETE', path),
};

export type Load<T> = { data?: T; error?: string; reload: () => void };
/** Loads data for a page. reload() asks the server again and keeps the old data on the screen until the new data is here. */
export function useLoad<T = any>(path: string | null): Load<T> {
  const [state, setState] = useState<{ path: string | null; data?: T; error?: string }>({ path });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!path) return;
    let current = true; // ignore an old answer that arrives after a newer request
    api.get<T>(path).then((data) => current && setState({ path, data }), (e: Error) => current && setState({ path, error: e.message }));
    return () => { current = false; };
  }, [path, turn]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const fresh = state.path === path;
  return { data: fresh ? state.data : undefined, error: fresh ? state.error : undefined, reload };
}
