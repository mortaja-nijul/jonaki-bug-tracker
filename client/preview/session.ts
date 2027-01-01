/** One browser tab is one session. Reloading the page starts again. */
let current: Record<string, unknown> = {};
const session = Object.assign(() => (req: any) => {
  req.sessionID = 'preview';
  const clear = (done: () => void) => { current = {}; done(); };
  req.session = new Proxy({}, {
    get: (_, name: string) => (name === 'regenerate' || name === 'destroy' ? clear : current[name]),
    set: (_, name: string, value) => { current[name] = value; return true; },
  });
}, {});
export default session;
