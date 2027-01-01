import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const banglaFont = () => readFile(path.resolve('server/assets/NotoSansBengali.ttf'));
