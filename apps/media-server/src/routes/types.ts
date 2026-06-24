export type MediaRow = {
    id: number;
    path: string;
    type: 'audio' | 'video';
    mime_type: string;
    title: string | null;
    duration: number | null;
    group_id: number | null;
    added_at: string;
    is_favorite: number; // SQLite integer: 0 or 1
    show_year: number;   // SQLite integer: 0 or 1
    last_played_at: string | null;
    play_count: number | null;
    timed_lyrics: string | null;
    year: number | null;
    parent_dir: string | null;
};

export type AudioMetadataRow = {
    media_file_id: number;
    genre: string | null;
    track_number: number | null;
    disc_number: number | null;
    album_artist: string | null;
    artist: string | null;
    album: string | null;
};

export type VideoMetadataRow = {
    media_file_id: number;
    series: string | null;
    season: number | null;
    episode: number | null;
    air_date: string | null;
    production_date: string | null;
    rating: string | null;
    resolution: string | null;
    video_type: 'Movie' | 'TV Episode' | 'Other' | null;
    video_codec: string | null;
    tmdb_id: number | null;
};

export type PersonRow = {
    id: number;
    display_name: string;
    prefix: string | null;
    first_name: string | null;
    middle_name: string | null;
    last_name: string | null;
    suffix: string | null;
    pronouns: string | null;
};

export type MediaPersonRow = {
    id: number;
    media_file_id: number;
    person_id: number;
    role: string;
};

export type GroupRow = {
    id: number;
    name: string;
    parent_id: number | null;
    agg_artist?: string | null;
    agg_album?: string | null;
    agg_video_type?: string | null;
    agg_series?: string | null;
    agg_season?: string | null;
    has_cover_art?: number; // 0 or 1
};

// Flat row returned by JOIN queries across media_files + both metadata tables
export type JoinedMediaRow = MediaRow & Omit<AudioMetadataRow, 'media_file_id'> & Omit<VideoMetadataRow, 'media_file_id'> & {
    tags_json: string | null;
};
