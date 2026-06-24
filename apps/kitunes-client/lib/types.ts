export type AudioMetadata = {
  genre: string | null;
  track_number: number | null;
  disc_number: number | null;
  album_artist: string | null;
};

export type VideoType = 'Movie' | 'TV Episode' | 'Other';

export type VideoMetadata = {
  series: string | null;
  season: number | null;
  episode: number | null;
  air_date: string | null;
  production_date: string | null;
  rating: string | null;
  resolution: string | null;
  video_type: VideoType | null;
  video_codec: string | null;
  tmdb_id: number | null;
};

export type TmdbSearchResult = {
  tmdb_id: number;
  type: 'movie' | 'tv';
  title: string;
  year: string | null;
  poster_url: string | null;
  overview: string | null;
};

export type TmdbImportData = {
  type: 'movie' | 'tv_episode';
  tmdb_id: number;
  title: string;
  series: string | null;
  season: number | null;
  episode: number | null;
  production_date: string | null;
  air_date: string | null;
  video_type: 'Movie' | 'TV Episode';
  poster_url: string | null;
  directors: Array<{ name: string }>;
  cast: Array<{ name: string; character: string }>;
};

export type Chapter = {
  id: number;
  media_file_id: number;
  chapter_index: number;
  title: string | null;
  start_ms: number;
  has_thumbnail: boolean;
};

export type TmdbSeason = {
  season_number: number;
  name: string;
  episode_count: number;
  air_date: string | null;
};

export type TmdbEpisode = {
  episode_number: number;
  name: string;
  air_date: string | null;
};

export type VideoShowSummary = {
  series: string;
  season_count: number;
  episode_count: number;
  representative_id: number;
};

export type VideoSeasonSummary = {
  season: number | null;
  episode_count: number;
  representative_id: number;
  tv_season_id: number | null;
  season_name: string | null;
  has_season_art: boolean;
};

export type TvSeasonRecord = {
  id: number;
  show_id: number;
  season: number;
  name: string | null;
};

export type ArtistSummary = {
  name: string;
  track_count: number;
  album_count: number;
  representative_id: number;
};

export type AlbumSummary = {
  album: string;
  artist: string | null;
  parent_dir: string | null;
  track_count: number;
  representative_id: number;
};

export type Person = {
  id: number;
  display_name: string;
  prefix: string | null;
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  suffix: string | null;
  pronouns: string | null;
};

export type MediaPerson = Person & {
  entry_id: number;
  role: string;
};

export type MediaItem = {
  id: number;
  path: string;
  type: 'audio' | 'video';
  mime_type: string;
  title: string | null;
  artist: string | null;
  album: string | null;
  duration: number | null;
  group_id: number | null;
  added_at: string;
  last_played_at: string | null;
  play_count: number;
  is_favorite: boolean;
  show_year: boolean;
  has_timed_lyrics: boolean;
  year: number | null;
  tags: string[];
  audio_metadata: AudioMetadata | null;
  video_metadata: VideoMetadata | null;
  /** Client-side only: overrides the stream URL when playing a transcoded file. */
  _playbackUrl?: string;
  /** Client-side only: which subtitle stream indices were extracted for this HLS session. */
  _subtitleStreamIndices?: number[];
  /** Client-side only: which subtitle stream index is initially selected (null = none). */
  _subtitleStreamIndex?: number | null;
  /** Client-side only: global stream index of a subtitle burned into the video (null = none). */
  _burnSubtitleIndex?: number | null;
  /** Client-side only: which audio stream index was used to start this HLS session (null = default). */
  _audioStreamIndex?: number | null;
  /** Client-side only: max resolution used to start this HLS session. */
  _maxResolution?: number | null;
};

export type MediaStreamRecord = {
  id: number;
  stream_index: number;
  codec_type: 'audio' | 'subtitle';
  codec_name: string | null;
  language: string | null;
  title: string | null;
  /** 0-based index within this codec_type group — used as `si=N` in the subtitles filter. */
  type_index: number;
};

export type MediaStreams = {
  audio: MediaStreamRecord[];
  subtitle: MediaStreamRecord[];
};

export type TranscodeQuality = 'high' | 'medium' | 'low';

export type TranscodeJob = {
  id: number;
  media_file_id: number;
  audio_stream_index: number;
  subtitle_stream_index: number | null;
  subtitle_type_index: number | null;
  quality: TranscodeQuality;
  max_resolution: number | null;
  status: 'pending' | 'running' | 'done' | 'error';
  progress: number;
  output_path: string | null;
  error_message: string | null;
  created_at: string;
  position: number;
};

export type TranscodeQueueItem = TranscodeJob & {
  media_title: string | null;
  media_path: string;
};

export type LibraryGroup = {
  id: number | null;
  name: string;
  parent_id: number | null;
  has_cover_art?: number; // 0 or 1
  content_type?: 'audio' | 'video' | 'mixed' | 'empty';
  /** Common artist across the subtree, 'Various' if mixed, null if none. */
  agg_artist?: string | null;
  /** Common album across the subtree, 'Various' if mixed, null if none. */
  agg_album?: string | null;
  /** Common video_type across the subtree, 'Various' if mixed, null if none. */
  agg_video_type?: string | null;
  /** Common series across the subtree, 'Various' if mixed, null if none. */
  agg_series?: string | null;
  /** Common season across the subtree as a string, 'Various' if mixed, null if none. */
  agg_season?: string | null;
};

export type LibraryGroupWithChildren = LibraryGroup & {
  children: LibraryGroup[];
};

export type LibraryGroupDetail = LibraryGroup & {
  children: LibraryGroup[];
  items: MediaItem[];
};

export type Playlist = {
  id: number;
  name: string;
  description: string | null;
};

export type PlaylistSummary = Playlist & {
  item_count: number;
  content_type: 'audio' | 'video' | 'mixed' | 'empty';
};

export type PlaylistDetail = Playlist & {
  items: MediaItem[];
};

export type FsEntry = {
  name: string;
  type: 'dir' | 'file';
  path: string;
  mime: string | null;
  is_media: boolean;
  in_library: boolean;
};

export type FsDirectory = {
  path: string;
  parent: string | null;
  entries: FsEntry[];
};

export type BatchAddResult = {
  added: MediaItem[];
  skipped: { path: string; reason: string }[];
};

export type StorageFile = {
  job_id: number;
  media_file_id: number;
  source_path: string;
  output_path: string | null;
  created_at: string;
  title: string;
  size_bytes: number;
  file_exists: boolean;
  audio_stream_index: number;
  subtitle_stream_index: number | null;
  subtitle_type_index: number | null;
  quality: TranscodeQuality;
  max_resolution: number | null;
};

export type StorageInfo = {
  files: StorageFile[];
  total_bytes: number;
  available_bytes: number | null;
};

export type DiskUsage = {
  db_bytes: number;
  cover_art_bytes: number;
  transcode_bytes: number;
  media_bytes: number;
  audio_bytes: number;
  video_bytes: number;
  total_bytes: number;
  available_bytes: number | null;
};

export type LyricLine = {
  text: string;
  start_ms: number;
};

export type IntegrityItem = {
  id: number;
  path: string;
  title: string | null;
};

export type IntegrityResult = {
  count: number;
  items: IntegrityItem[];
};
