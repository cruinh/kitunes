import { useServerStore } from '../store/serverStore';
import type {
  MediaItem,
  AudioMetadata,
  VideoMetadata,
  Person,
  MediaPerson,
  LibraryGroupWithChildren,
  LibraryGroupDetail,
  LibraryGroup,
  Playlist,
  PlaylistSummary,
  PlaylistDetail,
  FsDirectory,
  BatchAddResult,
  MediaStreams,
  TranscodeJob,
  TranscodeQueueItem,
  TranscodeQuality,
  StorageInfo,
  DiskUsage,
  IntegrityResult,
  LyricLine,
  TmdbSearchResult,
  TmdbImportData,
  TmdbSeason,
  TmdbEpisode,
  Chapter,
  ArtistSummary,
  AlbumSummary,
  VideoShowSummary,
  VideoSeasonSummary,
  TvSeasonRecord,
} from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

function getBaseUrl(): string {
  return useServerStore.getState().url;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${getBaseUrl()}${path}`;
  const signal = options?.signal ?? AbortSignal.timeout(15_000);
  const res = await fetch(url, { ...options, signal });

  if (res.status === 204) {
    return undefined as T;
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new ApiError(res.status, body.error ?? res.statusText);
  }

  return res.json() as Promise<T>;
}

function json(body: unknown, method = 'POST'): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

// ─── Library ────────────────────────────────────────────────────────────────

export const library = {
  list: () =>
    request<MediaItem[]>('/library'),

  search: (q: string, groupId?: number) =>
    request<{ items: MediaItem[]; groups: LibraryGroup[] }>(`/library/search?q=${encodeURIComponent(q)}${groupId != null ? `&group_id=${groupId}` : ''}`),

  add: (path: string) =>
    request<MediaItem>('/library', json({ path })),

  updateMetadata: (id: number, data: { title?: string; artist?: string; album?: string; year?: number | null; show_year?: boolean }) =>
    request<MediaItem>(`/library/${id}`, json(data, 'PATCH')),

  updateAudioMetadata: (id: number, data: Partial<AudioMetadata>) =>
    request<MediaItem>(`/library/${id}/audio-metadata`, json(data, 'PATCH')),

  updateVideoMetadata: (id: number, data: Partial<VideoMetadata>) =>
    request<MediaItem>(`/library/${id}/video-metadata`, json(data, 'PATCH')),

  markPlayed: (id: number) =>
    request<void>(`/library/${id}/played`, { method: 'POST' }),

  getPeople: (id: number) =>
    request<MediaPerson[]>(`/people/for-media/${id}`),

  addPerson: (id: number, person_id: number, role: string) =>
    request<MediaPerson>(`/people/for-media/${id}`, json({ person_id, role })),

  removePerson: (mediaId: number, entryId: number) =>
    request<void>(`/people/for-media/${mediaId}/${entryId}`, { method: 'DELETE' }),

  toggleFavorite: (id: number) =>
    request<MediaItem>(`/library/${id}/favorite`, { method: 'PATCH' }),

  moveToGroup: (id: number, group_id: number | null) =>
    request<MediaItem>(`/library/${id}/group`, json({ group_id }, 'PATCH')),

  remove: (id: number) =>
    request<void>(`/library/${id}`, { method: 'DELETE' }),

  addBatch: (paths: string[]) =>
    request<BatchAddResult>('/library/batch', json({ paths })),

  getLyrics: (id: number) =>
    request<{ lyrics: string | null }>(`/library/${id}/lyrics`),

  updateLyrics: (id: number, lyrics: string | null) =>
    request<void>(`/library/${id}/lyrics`, json({ lyrics }, 'PUT')),

  getTimedLyrics: (id: number) =>
    request<{ lines: LyricLine[] | null }>(`/library/${id}/timed-lyrics`),

  updateTimedLyrics: (id: number, lines: LyricLine[] | null) =>
    request<void>(`/library/${id}/timed-lyrics`, json({ lines }, 'PUT')),

  importTimedLyrics: (id: number) =>
    request<{ lines: LyricLine[] | null; found: boolean }>(`/library/${id}/timed-lyrics/import`, { method: 'POST' }),

  updateTags: (id: number, tags: string[]) =>
    request<MediaItem>(`/library/${id}/tags`, json({ tags }, 'PUT')),

  listAllTags: () =>
    request<string[]>('/library/tags'),

  resetMetadata: (id: number) =>
    request<MediaItem>(`/library/${id}/reset-metadata`, { method: 'POST' }),

  upload: (
    file: File,
    directory: string,
    groupId: number | null,
    onProgress: (pct: number) => void,
  ): Promise<MediaItem> =>
    new Promise((resolve, reject) => {
      const form = new FormData();
      form.append('directory', directory);
      if (groupId != null) form.append('group_id', String(groupId));
      form.append('file', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${getBaseUrl()}/library/upload`);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        if (xhr.status === 201) {
          try { resolve(JSON.parse(xhr.responseText) as MediaItem); }
          catch { reject(new ApiError(0, 'Invalid response')); }
        } else {
          const msg = (() => { try { return (JSON.parse(xhr.responseText) as { error?: string }).error; } catch { return undefined; } })();
          reject(new ApiError(xhr.status, msg ?? `Upload failed (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new ApiError(0, 'Network error'));
      xhr.send(form);
    }),
};

// ─── Groups ─────────────────────────────────────────────────────────────────

export const groups = {
  getRoot: () =>
    request<LibraryGroupDetail>('/library-groups/root'),

  listRoot: () =>
    request<LibraryGroupWithChildren[]>('/library-groups'),

  listAll: () =>
    request<LibraryGroup[]>('/library-groups/all'),

  get: (id: number) =>
    request<LibraryGroupDetail>(`/library-groups/${id}`),

  create: (data: { name: string; parent_id?: number }) =>
    request<LibraryGroup>('/library-groups', json(data)),

  update: (id: number, data: { name?: string; parent_id?: number | null }) =>
    request<LibraryGroup>(`/library-groups/${id}`, json(data, 'PATCH')),

  delete: (id: number) =>
    request<void>(`/library-groups/${id}`, { method: 'DELETE' }),

  getSubtree: (id: number) =>
    request<{ id: number; name: string; parent_id: number | null }[]>(`/library-groups/${id}/subtree`),
};

// ─── Playlists ───────────────────────────────────────────────────────────────

export const playlists = {
  list: () =>
    request<PlaylistSummary[]>('/playlists'),

  get: (id: number) =>
    request<PlaylistDetail>(`/playlists/${id}`),

  create: (data: { name: string; description?: string }) =>
    request<Playlist>('/playlists', json(data)),

  update: (id: number, data: { name?: string; description?: string | null }) =>
    request<Playlist>(`/playlists/${id}`, json(data, 'PATCH')),

  delete: (id: number) =>
    request<void>(`/playlists/${id}`, { method: 'DELETE' }),

  addItems: (id: number, media_ids: number[]) =>
    request<void>(`/playlists/${id}/items`, json({ media_ids })),

  removeItem: (id: number, mediaId: number) =>
    request<void>(`/playlists/${id}/items/${mediaId}`, { method: 'DELETE' }),

  reorder: (id: number, ordered_ids: number[]) =>
    request<void>(`/playlists/${id}/items/order`, json({ ordered_ids }, 'PUT')),
};

// ─── People ──────────────────────────────────────────────────────────────────

export const people = {
  list: () =>
    request<Person[]>('/people'),

  create: (data: Omit<Person, 'id'>) =>
    request<Person>('/people', json(data)),

  update: (id: number, data: Partial<Omit<Person, 'id'>>) =>
    request<Person>(`/people/${id}`, json(data, 'PATCH')),

  delete: (id: number) =>
    request<void>(`/people/${id}`, { method: 'DELETE' }),
};

// ─── Streaming ───────────────────────────────────────────────────────────────

export const fs = {
  browse: (path: string) =>
    request<FsDirectory>(`/fs?path=${encodeURIComponent(path)}`),

  mkdir: (parentPath: string, name: string) =>
    request<{ path: string }>('/fs/mkdir', json({ path: parentPath, name }, 'POST')),
};

export const stream = {
  url: (id: number) => `${getBaseUrl()}/stream/${id}`,
};

export const artwork = {
  url: (id: number, cacheBust?: number) =>
    `${getBaseUrl()}/artwork/${id}${cacheBust ? `?t=${cacheBust}` : ''}`,

  update: async (id: number, file: File): Promise<void> => {
    const formData = new FormData();
    formData.append('image', file);
    const url = `${getBaseUrl()}/artwork/${id}`;
    const res = await fetch(url, { method: 'PUT', body: formData });
    if (res.status === 204) return;
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      throw new ApiError(res.status, body.error ?? res.statusText);
    }
  },

  revert: (id: number): Promise<void> =>
    request<void>(`/artwork/${id}/revert`, { method: 'POST' }),
};

export const groupArtwork = {
  url: (groupId: number, cacheBust?: number) =>
    `${getBaseUrl()}/library-groups/${groupId}/artwork${cacheBust ? `?t=${cacheBust}` : ''}`,

  update: async (groupId: number, file: File): Promise<void> => {
    const formData = new FormData();
    formData.append('image', file);
    const url = `${getBaseUrl()}/library-groups/${groupId}/artwork`;
    const res = await fetch(url, { method: 'PUT', body: formData });
    if (res.status === 204) return;
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      throw new ApiError(res.status, body.error ?? res.statusText);
    }
  },

  remove: (groupId: number): Promise<void> =>
    request<void>(`/library-groups/${groupId}/artwork`, { method: 'DELETE' }),
};

// ─── Transcode ────────────────────────────────────────────────────────────────

export const transcode = {
  /** URL to stream a finished transcoded MP4. */
  url: (jobId: number) => `${getBaseUrl()}/transcoded/${jobId}`,

  /** List all transcode jobs for a media file. */
  listJobs: (mediaId: number) =>
    request<TranscodeJob[]>(`/library/${mediaId}/transcode-jobs`),

  /** Poll a single job. */
  getJob: (jobId: number) =>
    request<TranscodeJob>(`/transcode-jobs/${jobId}`),

  /** Start a transcode (idempotent — returns existing job if settings match). */
  start: (mediaId: number, body: {
    audio_stream_index: number;
    subtitle_stream_index: number | null;
    subtitle_type_index: number | null;
    quality?: TranscodeQuality;
    max_resolution?: number | null;
  }) =>
    request<TranscodeJob>(`/library/${mediaId}/transcode`, json(body)),

  /** Delete a job and its output file. */
  deleteJob: (jobId: number) =>
    request<void>(`/transcode-jobs/${jobId}`, { method: 'DELETE' }),

  /** Get audio and subtitle tracks available for a video file. */
  getStreams: (mediaId: number) =>
    request<MediaStreams>(`/library/${mediaId}/streams`),

  /** List all pending and running jobs (the queue). */
  listQueue: () =>
    request<TranscodeQueueItem[]>('/transcode-jobs'),

  /** Reorder pending jobs by supplying their IDs in the desired order. */
  reorderQueue: (ordered_ids: number[]) =>
    request<void>('/transcode-jobs/reorder', json({ ordered_ids }, 'PUT')),

  /** Move a pending job to the front of the queue. */
  prioritizeJob: (jobId: number) =>
    request<void>(`/transcode-jobs/${jobId}/prioritize`, { method: 'POST' }),

  /** Cancel (delete) a pending or running job. */
  cancelJob: (jobId: number) =>
    request<void>(`/transcode-jobs/${jobId}`, { method: 'DELETE' }),
};

// ─── HLS streaming ───────────────────────────────────────────────────────────

export const hls = {
  start: (mediaFileId: number, options: { max_resolution?: number | null; audio_stream_index?: number | null; burn_subtitle_index?: number | null; start_time?: number | null } = {}) =>
    request<{ session_id: string; has_subtitles: boolean; subtitle_stream_indices: number[] }>(
      '/hls/start', json({ media_file_id: mediaFileId, ...options })
    ),

  manifestUrl: (sessionId: string) =>
    `${getBaseUrl()}/hls/${sessionId}/index.m3u8`,

  subtitleUrl: (sessionId: string, streamIndex: number) =>
    `${getBaseUrl()}/hls/${sessionId}/subs/${streamIndex}`,

  stop: (sessionId: string) =>
    request<void>(`/hls/${sessionId}`, { method: 'DELETE' }),

  progress: (sessionId: string) =>
    request<{ transcoded_seconds: number; finished: boolean }>(`/hls/${sessionId}/progress`),
};

// ─── TMDB ─────────────────────────────────────────────────────────────────────

export const tmdb = {
  search: (q: string, type: 'movie' | 'tv') =>
    request<TmdbSearchResult[]>(`/tmdb/search?q=${encodeURIComponent(q)}&type=${type}`),

  movieDetail: (tmdbId: number) =>
    request<TmdbImportData>(`/tmdb/movie/${tmdbId}`),

  episodeDetail: (seriesId: number, season: number, episode: number) =>
    request<TmdbImportData>(`/tmdb/tv/${seriesId}/episode?season=${season}&episode=${episode}`),

  seasons: (seriesId: number) =>
    request<TmdbSeason[]>(`/tmdb/tv/${seriesId}/seasons`),

  seasonEpisodes: (seriesId: number, seasonNumber: number) =>
    request<TmdbEpisode[]>(`/tmdb/tv/${seriesId}/season/${seasonNumber}`),

  movieImages: (tmdbId: number) =>
    request<{ file_path: string; poster_url: string }[]>(`/tmdb/movie/${tmdbId}/images`),

  tvSeasonImages: (seriesId: number, seasonNumber: number) =>
    request<{ file_path: string; poster_url: string }[]>(`/tmdb/tv/${seriesId}/season/${seasonNumber}/images`),

  importPoster: (mediaId: number, posterPath: string) =>
    request<void>(`/tmdb/poster/${mediaId}`, json({ poster_path: posterPath })),

  importSeasonPoster: (showId: number, season: number, posterPath: string) =>
    request<void>(`/tmdb/season-poster/${showId}/${season}`, json({ poster_path: posterPath })),
};

// ─── Admin ────────────────────────────────────────────────────────────────────

export const admin = {
  /** List all transcoded files with sizes and available disk space. */
  getStorage: () =>
    request<StorageInfo>('/admin/storage'),

  /** Delete all done transcode jobs and their output files. */
  deleteAllStorage: () =>
    request<void>('/admin/storage', { method: 'DELETE' }),

  /** Delete a specific done transcode job and its output file. */
  deleteStorageJob: (jobId: number) =>
    request<void>(`/admin/storage/${jobId}`, { method: 'DELETE' }),

  /** Get a breakdown of disk usage by category. */
  getDiskUsage: () =>
    request<DiskUsage>('/admin/disk-usage'),

  /** Check which library records point to files that no longer exist. */
  checkIntegrity: () =>
    request<IntegrityResult>('/admin/integrity'),

  /** Remove all library records pointing to missing files. */
  deleteInvalidRecords: () =>
    request<{ removed: number }>('/admin/integrity', { method: 'DELETE' }),

  /** Relink a record to a new file path (used after files are moved/renamed). */
  relinkItem: (id: number, newPath: string) =>
    request<{ ok: boolean }>(`/admin/integrity/${id}`, json({ new_path: newPath }, 'PATCH')),

};

// ─── Chapters ─────────────────────────────────────────────────────────────────

export const chapters = {
  list: (mediaId: number) =>
    request<Chapter[]>(`/chapters/${mediaId}`),

  generate: (mediaId: number) =>
    request<{ chapters_found: number; thumbnails_generated: number }>(
      `/chapters/${mediaId}/generate`,
      { method: 'POST' }
    ),

  thumbnailUrl: (mediaId: number, chapterIndex: number, cacheBust?: number) =>
    `${getBaseUrl()}/chapters/${mediaId}/${chapterIndex}/thumbnail${cacheBust ? `?t=${cacheBust}` : ''}`,
};

// ─── Music browse ─────────────────────────────────────────────────────────────

export type TagFilter = { include: string[]; exclude: string[] };

function tagFilterParams(filter?: TagFilter): string {
  if (!filter || (filter.include.length === 0 && filter.exclude.length === 0)) return '';
  const p = new URLSearchParams();
  if (filter.include.length > 0) p.set('include_tags', filter.include.join(','));
  if (filter.exclude.length > 0) p.set('exclude_tags', filter.exclude.join(','));
  return `?${p}`;
}

export const music = {
  tags: () =>
    request<string[]>('/library/music/tags'),

  artists: (filter?: TagFilter) =>
    request<ArtistSummary[]>(`/library/music/artists${tagFilterParams(filter)}`),

  albums: (artist?: string, filter?: TagFilter) => {
    const p = new URLSearchParams();
    if (artist) p.set('artist', artist);
    if (filter?.include.length) p.set('include_tags', filter.include.join(','));
    if (filter?.exclude.length) p.set('exclude_tags', filter.exclude.join(','));
    const qs = p.toString();
    return request<AlbumSummary[]>(`/library/music/albums${qs ? `?${qs}` : ''}`);
  },

  artistItems: (name: string) =>
    request<MediaItem[]>(`/library/music/artists/${encodeURIComponent(name)}/items`),

  albumItems: (album: string, artist: string, folder?: string | null) => {
    const params = new URLSearchParams({ artist });
    if (folder) params.set('folder', folder);
    return request<MediaItem[]>(`/library/music/albums/${encodeURIComponent(album)}/items?${params}`);
  },
};

// ─── Video browse ─────────────────────────────────────────────────────────────

export const videos = {
  movies: () =>
    request<MediaItem[]>('/library/video/movies'),

  shows: () =>
    request<VideoShowSummary[]>('/library/video/tv-shows'),

  seasons: (representativeId: number) =>
    request<VideoSeasonSummary[]>(`/library/video/tv-shows/${representativeId}/seasons`),

  episodes: (representativeId: number, season: number | null) =>
    request<MediaItem[]>(`/library/video/tv-shows/${representativeId}/season/${season ?? 'null'}`),

  allEpisodes: (representativeId: number) =>
    request<MediaItem[]>(`/library/video/tv-shows/${representativeId}/episodes`),

  other: () =>
    request<MediaItem[]>('/library/video/other'),

  patchSeasonMeta: (showId: number, season: number, data: { name?: string | null }) =>
    request<TvSeasonRecord>(`/library/video/tv-shows/${showId}/season/${season}/metadata`, json(data, 'PATCH')),

  putSeasonArtwork: (showId: number, season: number, file: File) => {
    const form = new FormData();
    form.append('image', file);
    return request<void>(`/library/video/tv-shows/${showId}/season/${season}/artwork`, {
      method: 'PUT',
      body: form,
    });
  },

  deleteSeasonArtwork: (showId: number, season: number) =>
    request<void>(`/library/video/tv-shows/${showId}/season/${season}/artwork`, { method: 'DELETE' }),

  seasonArtworkUrl: (showId: number, season: number, cacheBust?: number) => {
    const base = `${getBaseUrl()}/library/video/tv-shows/${showId}/season/${season}/artwork`;
    return cacheBust ? `${base}?t=${cacheBust}` : base;
  },
};

export const server = {
  buildInfo: () =>
    request<{ version: string; commit: string }>('/build-info'),
};

