import { homedir } from 'node:os';
import path from 'node:path';

const required = (key: string): string => {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required environment variable: ${key}`);
  return val;
};

const optional = (key: string): string | undefined => process.env[key] || undefined;

const httpsEnabled = process.env['HTTPS'] === 'true';

export const config = {
  port: parseInt(process.env['PORT'] ?? '3000', 10),
  dbPath: required('DB_PATH'),
  transcodeDir: process.env['TRANSCODE_DIR'] ?? path.join(homedir(), '.kitunes', 'transcodes'),
  chapterThumbnailsDir: process.env['CHAPTER_THUMBNAILS_DIR'] ?? path.join(homedir(), '.kitunes', 'chapter-thumbnails'),
  https: httpsEnabled,
  certPath: httpsEnabled ? required('CERT_PATH') : optional('CERT_PATH'),
  keyPath: httpsEnabled ? required('KEY_PATH') : optional('KEY_PATH'),
  corsOrigin: required('CORS_ORIGIN'),
  tmdbReadToken: optional('TMDB_READ_ACCESS_TOKEN'),
} as const satisfies {
  port: number;
  dbPath: string;
  transcodeDir: string;
  chapterThumbnailsDir: string;
  https: boolean;
  certPath: string | undefined;
  keyPath: string | undefined;
  corsOrigin: string;
  tmdbReadToken: string | undefined;
};
