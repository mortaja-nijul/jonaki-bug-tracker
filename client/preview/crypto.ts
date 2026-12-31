// The two pieces of node:crypto that the app uses, for the browser.
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
export const randomBytes = (n: number) => ({ toString: () => hex(crypto.getRandomValues(new Uint8Array(n))) });
/** Only for the browser demo, where there is nothing to protect. The real server uses SHA-256. */
export const createHash = () => ({ update: (text: string) => ({ digest: () => hex(new TextEncoder().encode(text)) }) });
