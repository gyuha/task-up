import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const dataDir = resolve(process.env.DATA_DIR ?? 'data');
export const uploadDir = join(dataDir, 'uploads');
export const dbFile = join(dataDir, 'task-up.sqlite');

mkdirSync(uploadDir, { recursive: true });
