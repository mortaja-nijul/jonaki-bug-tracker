/** A very small stand-in for Express, so the preview can run the real routes inside the browser. */
type Handler = (...args: any[]) => any;
type Layer = { method?: string; path: string; exact: boolean; handlers: (Handler | Mini)[] };

function match(pattern: string, path: string, exact: boolean) {
  const want = pattern.split('/').filter(Boolean), have = path.split('/').filter(Boolean);
  if (exact ? want.length !== have.length : want.length > have.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) params[want[i].slice(1)] = decodeURIComponent(have[i]);
    else if (want[i] !== have[i]) return null;
  }
  return { params, rest: '/' + have.slice(want.length).join('/') };
}

export class Mini {
  layers: Layer[] = [];
  add(method: string | undefined, args: any[]) {
    const path = typeof args[0] === 'string' ? args.shift() : '/';
    this.layers.push({ method, path, exact: !!method, handlers: args.filter(Boolean) });
  }
  use(...a: any[]) { this.add(undefined, a); }
  get(...a: any[]) { this.add('GET', a); }
  post(...a: any[]) { this.add('POST', a); }
  patch(...a: any[]) { this.add('PATCH', a); }
  delete(...a: any[]) { this.add('DELETE', a); }
  set() {}
  async run(req: any, res: any): Promise<void> {
    const { path, baseUrl } = req;
    for (const layer of this.layers) {
      if (res.done) return;
      if (layer.method && layer.method !== req.method) continue;
      const hit = match(layer.path, path, layer.exact);
      if (!hit) continue;
      for (const handler of layer.handlers) {
        if (res.done) return;
        if (handler instanceof Mini) {
          Object.assign(req, { path: hit.rest, baseUrl: baseUrl + (layer.path === '/' ? '' : layer.path) });
          await handler.run(req, res);
          Object.assign(req, { path, baseUrl });
        } else if (handler.length < 4) { // 4 arguments means an error handler; the transport calls that one
          req.params = hit.params;
          await handler(req, res, () => {});
        }
      }
    }
  }
}
const express = Object.assign(() => new Mini(), { json: () => undefined });
export const Router = () => new Mini();
export default express;
