export const banglaFont = async () => new Uint8Array(await (await fetch(new URL('bangla.ttf', document.baseURI))).arrayBuffer());
