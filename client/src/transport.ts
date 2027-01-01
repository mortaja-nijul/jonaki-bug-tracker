export type Answer = { status: number; body: any };

/** Sends one request to the server. The browser demo replaces only this file. */
export async function transport(method: string, path: string, body?: unknown): Promise<Answer> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
export async function download(path: string) { window.location.assign(`/api${path}`); }
