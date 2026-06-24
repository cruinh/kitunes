export type LyricLine = { text: string; start_ms: number };

export function parseLrc(lrc: string): LyricLine[] {
    const lines: LyricLine[] = [];
    for (const raw of lrc.split('\n')) {
        const m = /^\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)$/.exec(raw.trim());
        if (!m) continue;
        const ms = (Number(m[1]) * 60 + Number(m[2])) * 1000
            + (m[3].length === 2 ? Number(m[3]) * 10 : Number(m[3]));
        const text = m[4].trim();
        if (text) lines.push({ text, start_ms: ms });
    }
    return lines.sort((a, b) => a.start_ms - b.start_ms);
}

export async function fetchTimedLyrics(
    title: string | null,
    artist: string | null,
    album: string | null,
    duration: number | null,
): Promise<LyricLine[] | null> {
    const params = new URLSearchParams({
        track_name: title ?? '',
        artist_name: artist ?? '',
        album_name: album ?? '',
        duration: String(Math.round(duration ?? 0)),
    });
    try {
        const res = await fetch(`https://lrclib.net/api/get?${params}`, {
            headers: { 'Lrclib-Client': 'Kitunes Media Server' },
        });
        if (!res.ok) return null;
        const data = await res.json() as { syncedLyrics?: string | null };
        if (!data.syncedLyrics) return null;
        const lines = parseLrc(data.syncedLyrics);
        return lines.length > 0 ? lines : null;
    } catch {
        return null;
    }
}
