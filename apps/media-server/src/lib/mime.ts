
import path from 'node:path';

const MIME_TYPES: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.flac': 'audio/flac',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.opus': 'audio/opus',
    '.mp4': 'video/mp4',
    '.mkv': 'video/x-matroska',
    '.mov': 'video/quicktime',
    '.avi': 'video/x-msvideo',
    '.webm': 'video/webm',
    '.m4v': 'video/mp4',
    '.ogv': 'video/ogg',
}

export function getMimeType(filePath: string): string | null {
    const ext = path.extname(filePath).toLowerCase();
    return MIME_TYPES[ext] ?? null;
}
