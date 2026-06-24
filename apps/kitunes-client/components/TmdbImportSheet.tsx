import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useEffect, useState, useRef } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { library, people, tmdb } from '../lib/api';
import StandardButton from './StandardButton';
import { useArtworkStore } from '../store/artworkStore';
import { useColors } from '../lib/useColors';
import { accent } from '../lib/tokens';
import type { TmdbEpisode, TmdbImportData, TmdbSearchResult, TmdbSeason, VideoType } from '../lib/types';

type Stage = 'search' | 'episode' | 'preview' | 'importing';

export type TmdbImportContentProps = {
  mediaId: number;
  currentTitle: string | null;
  currentSeries: string | null;
  currentVideoType: VideoType | null;
  visible: boolean;
  onDone: () => void;
  initialSearchType?: 'movie' | 'tv';
  onSearchTypeChange?: (type: 'movie' | 'tv') => void;
  /** When set, auto-advance skips the season picker for this season number. */
  currentSeason?: number | null;
  /** When set, auto-advance skips the episode picker for this episode number. */
  currentEpisode?: number | null;
  /** TMDB series ID already stored on the item — enables direct-fetch fast path. */
  currentTmdbId?: number | null;
};

export function TmdbImportContent({
  mediaId,
  currentTitle,
  currentSeries,
  currentVideoType,
  visible,
  onDone,
  initialSearchType,
  onSearchTypeChange,
  currentSeason,
  currentEpisode,
  currentTmdbId,
}: TmdbImportContentProps) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const bumpArtwork = useArtworkStore((s) => s.bumpVersion);

  const defaultType = currentVideoType === 'TV Episode' ? 'tv' : 'movie';
  const defaultQuery = currentSeries ?? (defaultType === 'movie' ? ((currentTitle ?? '').replace(/\s*\(\d{4}\)\s*$/, '').trim()) : '');

  const [stage, setStage] = useState<Stage>('search');
  const [searchType, setSearchType] = useState<'movie' | 'tv'>(initialSearchType ?? defaultType);
  const [query, setQuery] = useState(defaultQuery);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<TmdbSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  // TV episode step
  const [selectedSeries, setSelectedSeries] = useState<TmdbSearchResult | null>(null);
  const [seasons, setSeasons] = useState<TmdbSeason[]>([]);
  const [seasonsLoading, setSeasonsLoading] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<TmdbSeason | null>(null);
  const [episodes, setEpisodes] = useState<TmdbEpisode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);

  // Preview step
  const [importData, setImportData] = useState<TmdbImportData | null>(null);
  const [importPoster, setImportPoster] = useState(true);
  const [importPeople, setImportPeople] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);

  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  // true while the initial auto-open sequence is in progress; cleared on user interaction
  const autoAdvanceRef = useRef(false);
  // true when we took the fast path (direct episode fetch), so Back from preview goes to search
  const usedFastPathRef = useRef(false);

  // Reset state when the sheet closes (so reopening the same item starts fresh).
  useEffect(() => {
    if (!visible) {
      setStage('search');
      setSearchType(defaultType);
      setQuery(defaultQuery);
      setResults([]);
      setSearchError(null);
      setSelectedSeries(null);
      setSeasons([]);
      setSelectedSeason(null);
      setEpisodes([]);
      setImportData(null);
      setImportPoster(true);
      setImportPeople(true);
      setImportError(null);
      autoAdvanceRef.current = false;
      usedFastPathRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // On open: fast-path when tmdb_id+season+episode are known; otherwise auto-search.
  useEffect(() => {
    if (!visible) return;
    if (currentTmdbId != null && currentSeason != null && currentEpisode != null) {
      // Fast path: all identifiers are known — fetch episode detail directly.
      usedFastPathRef.current = true;
      setSearching(true);
      setSearchError(null);
      tmdb.episodeDetail(currentTmdbId, currentSeason, currentEpisode)
        .then((detail) => { setImportData(detail); setStage('preview'); })
        .catch(() => setSearchError('Could not auto-fetch episode. Search manually.'))
        .finally(() => setSearching(false));
    } else {
      autoAdvanceRef.current = currentSeason != null && currentEpisode != null;
      if (defaultQuery.trim()) runSearch(defaultQuery, initialSearchType ?? defaultType);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Auto-advance: single TV result from auto-search → pick it automatically.
  useEffect(() => {
    if (!autoAdvanceRef.current || stage !== 'search' || searching) return;
    if (results.length !== 1 || results[0].type !== 'tv' || currentSeason == null) return;
    const result = results[0];
    setSelectedSeries(result);
    setSeasons([]);
    setSelectedSeason(null);
    setEpisodes([]);
    setStage('episode');
    setSeasonsLoading(true);
    setSearchError(null);
    tmdb.seasons(result.tmdb_id)
      .then((data) => setSeasons(data))
      .catch(() => setSearchError('Failed to load seasons.'))
      .finally(() => setSeasonsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, searching, stage]);

  // Auto-advance: season is known → pick it automatically once seasons load.
  useEffect(() => {
    if (!autoAdvanceRef.current || stage !== 'episode' || seasonsLoading) return;
    if (currentSeason == null || seasons.length === 0 || selectedSeason != null || !selectedSeries) return;
    const match = seasons.find((s) => s.season_number === currentSeason);
    if (!match) return;
    setSelectedSeason(match);
    setEpisodes([]);
    setEpisodesLoading(true);
    setSearchError(null);
    tmdb.seasonEpisodes(selectedSeries.tmdb_id, match.season_number)
      .then((data) => setEpisodes(data))
      .catch(() => setSearchError('Failed to load episodes.'))
      .finally(() => setEpisodesLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasons, seasonsLoading, stage]);

  // Auto-advance: episode is known → pick it automatically once episodes load.
  useEffect(() => {
    if (!autoAdvanceRef.current || stage !== 'episode' || episodesLoading) return;
    if (currentEpisode == null || episodes.length === 0 || !selectedSeries || !selectedSeason) return;
    const match = episodes.find((e) => e.episode_number === currentEpisode);
    if (!match) return;
    setSearching(true);
    setSearchError(null);
    tmdb.episodeDetail(selectedSeries.tmdb_id, selectedSeason.season_number, match.episode_number)
      .then((detail) => { setImportData(detail); setStage('preview'); })
      .catch(() => setSearchError('Failed to fetch episode details.'))
      .finally(() => setSearching(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episodes, episodesLoading, stage]);

  const runSearch = async (q: string, type: 'movie' | 'tv') => {
    if (!q.trim()) { setResults([]); return; }
    setSearching(true);
    setSearchError(null);
    try {
      const res = await tmdb.search(q, type);
      setResults(res);
    } catch {
      setSearchError('Search failed. Check server connection.');
    } finally {
      setSearching(false);
    }
  };

  const onQueryChange = (text: string) => {
    autoAdvanceRef.current = false;
    setQuery(text);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => runSearch(text, searchType), 500);
  };

  const onTypeChange = (type: 'movie' | 'tv') => {
    autoAdvanceRef.current = false;
    setSearchType(type);
    onSearchTypeChange?.(type);
    setResults([]);
    if (query.trim()) runSearch(query, type);
  };

  const onPickResult = async (result: TmdbSearchResult) => {
    if (result.type === 'tv') {
      setSelectedSeries(result);
      setSeasons([]);
      setSelectedSeason(null);
      setEpisodes([]);
      setStage('episode');
      setSeasonsLoading(true);
      setSearchError(null);
      try {
        const data = await tmdb.seasons(result.tmdb_id);
        setSeasons(data);
      } catch {
        setSearchError('Failed to load seasons.');
      } finally {
        setSeasonsLoading(false);
      }
      return;
    }
    // Movie — fetch detail immediately
    setSearching(true);
    setSearchError(null);
    try {
      const detail = await tmdb.movieDetail(result.tmdb_id);
      setImportData(detail);
      setStage('preview');
    } catch {
      setSearchError('Failed to fetch movie details.');
    } finally {
      setSearching(false);
    }
  };

  const onPickSeason = async (season: TmdbSeason) => {
    if (!selectedSeries) return;
    setSelectedSeason(season);
    setEpisodes([]);
    setEpisodesLoading(true);
    setSearchError(null);
    try {
      const data = await tmdb.seasonEpisodes(selectedSeries.tmdb_id, season.season_number);
      setEpisodes(data);
    } catch {
      setSearchError('Failed to load episodes.');
    } finally {
      setEpisodesLoading(false);
    }
  };

  const onPickEpisode = async (episode: TmdbEpisode) => {
    if (!selectedSeries || !selectedSeason) return;
    setSearching(true);
    setSearchError(null);
    try {
      const detail = await tmdb.episodeDetail(selectedSeries.tmdb_id, selectedSeason.season_number, episode.episode_number);
      setImportData(detail);
      setStage('preview');
    } catch {
      setSearchError('Failed to fetch episode details.');
    } finally {
      setSearching(false);
    }
  };

  const onConfirmImport = async () => {
    if (!importData) return;
    setStage('importing');
    setImportError(null);
    try {
      // 1. Core metadata
      const dateStr = importData.production_date ?? importData.air_date;
      const derivedYear = dateStr ? Number(dateStr.slice(0, 4)) : null;
      await library.updateMetadata(mediaId, {
        title: importData.title,
        ...(derivedYear != null && { year: derivedYear }),
      });

      // 2. Video metadata
      await library.updateVideoMetadata(mediaId, {
        video_type: importData.video_type,
        series: importData.series,
        season: importData.season,
        episode: importData.episode,
        air_date: importData.air_date,
        production_date: importData.production_date,
        tmdb_id: importData.tmdb_id,
      });

      // 3. Poster
      if (importPoster && importData.poster_url) {
        const posterPath = importData.poster_url.replace(/^.*\/w500/, '');
        await tmdb.importPoster(mediaId, posterPath);
        bumpArtwork(mediaId);
      }

      // 4. People
      if (importPeople && (importData.directors.length > 0 || importData.cast.length > 0)) {
        const allPeople = await people.list();
        const byName = new Map(allPeople.map((p) => [p.display_name.toLowerCase(), p]));

        const findOrCreate = async (name: string) => {
          const existing = byName.get(name.toLowerCase());
          if (existing) return existing;
          const created = await people.create({ display_name: name, prefix: null, first_name: null, middle_name: null, last_name: null, suffix: null, pronouns: null });
          byName.set(created.display_name.toLowerCase(), created);
          return created;
        };

        for (const d of importData.directors) {
          const person = await findOrCreate(d.name);
          await library.addPerson(mediaId, person.id, 'Director').catch(() => {});
        }
        for (const a of importData.cast) {
          const person = await findOrCreate(a.name);
          await library.addPerson(mediaId, person.id, 'Actor').catch(() => {});
        }
      }

      // Refresh queries
      queryClient.invalidateQueries({ queryKey: ['library', mediaId] });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['library-groups'] });
      queryClient.invalidateQueries({ queryKey: ['media-people', mediaId] });

      onDone();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
      setStage('preview');
    }
  };

  const posterSource = importData?.poster_url ? { uri: importData.poster_url } : null;

  return (
    <View className="flex-1">
      {/* ── Search stage ─────────────────────────────────────── */}
      {stage === 'search' && (
        <View className="flex-1 p-4">
          {/* Type selector */}
          <View className="flex-row border border-hairline border-border rounded-lg overflow-hidden mb-3">
            {(['movie', 'tv'] as const).map((t, i) => (
              <Pressable
                key={t}
                className={`flex-1 py-[9px] items-center${searchType === t ? ' bg-accent' : ''}${i === 0 ? ' border-r border-hairline border-border' : ''}`}
                onPress={() => onTypeChange(t)}
              >
                <Text className={`text-sm font-semibold${searchType === t ? ' text-white' : ' text-text-secondary'}`}>
                  {t === 'movie' ? 'Movie' : 'TV Series'}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Search input */}
          <View className="flex-row items-center gap-2 border border-border rounded-lg px-3 py-2.5 mb-2 bg-background-secondary">
            <FontAwesome name="search" size={14} color={colors.iconSecondary} />
            <TextInput
              className="flex-1 text-[15px] text-text"
              value={query}
              onChangeText={onQueryChange}
              placeholder="Search TMDB…"
              placeholderTextColor={colors.textDim}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={() => runSearch(query, searchType)}
            />
            {searching && <ActivityIndicator size="small" color={accent} />}
          </View>

          {searchError && <Text className="text-[13px] text-danger mb-1">{searchError}</Text>}

          {/* Results */}
          <ScrollView className="flex-1" keyboardShouldPersistTaps="handled">
            {results.map((r) => (
              <Pressable key={r.tmdb_id} className="flex-row items-center gap-3 py-2.5 border-b border-hairline border-border" onPress={() => onPickResult(r)}>
                {r.poster_url
                  ? <Image source={{ uri: r.poster_url }} className="w-11 h-[66px] rounded" />
                  : <View className="w-11 h-[66px] rounded bg-background-secondary" />
                }
                <View className="flex-1 gap-0.5">
                  <Text className="text-sm font-semibold text-text" numberOfLines={2}>{r.title}</Text>
                  {r.year && <Text className="text-xs text-text-secondary">{r.year}</Text>}
                  {r.overview && (
                    <Text className="text-xs text-text-dim mt-0.5" numberOfLines={2}>{r.overview}</Text>
                  )}
                </View>
                <FontAwesome name="chevron-right" size={12} color={colors.iconDisabled} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      {/* ── Episode select stage ──────────────────────────────── */}
      {stage === 'episode' && selectedSeries && (
        <View className="flex-1 p-4">
          <Pressable className="flex-row items-center gap-1.5 mb-4" onPress={() => { autoAdvanceRef.current = false; setStage('search'); }}>
            <FontAwesome name="chevron-left" size={13} color={accent} />
            <Text className="text-[15px] text-accent">Back</Text>
          </Pressable>

          <View className="flex-row items-center gap-3 p-3 rounded-[10px] mb-3 bg-background-secondary">
            {selectedSeries.poster_url
              ? <Image source={{ uri: selectedSeries.poster_url }} className="w-11 h-[66px] rounded" />
              : <View className="w-11 h-[66px] rounded bg-background-elevated" />
            }
            <View className="flex-1">
              <Text className="text-[15px] font-semibold text-text">{selectedSeries.title}</Text>
              {selectedSeries.year && <Text className="text-[13px] mt-0.5 text-text-secondary">{selectedSeries.year}</Text>}
            </View>
          </View>

          {searchError && <Text className="text-[13px] text-danger mb-1">{searchError}</Text>}
          {searching && <ActivityIndicator className="mb-2" color={accent} />}

          <ScrollView className="flex-1" keyboardShouldPersistTaps="handled">
            {seasonsLoading && <ActivityIndicator className="my-4" color={accent} />}

            {!seasonsLoading && seasons.map((season) => {
              const isExpanded = selectedSeason?.season_number === season.season_number;
              return (
                <View key={season.season_number}>
                  <Pressable
                    className={`flex-row items-center py-3 px-1 border-b border-hairline border-border gap-2${isExpanded ? ' bg-background-secondary' : ''}`}
                    onPress={() => isExpanded ? setSelectedSeason(null) : onPickSeason(season)}
                  >
                    <View className="flex-1">
                      <Text className="text-sm font-semibold text-text">{season.name}</Text>
                      <Text className="text-xs mt-0.5 text-text-secondary">
                        {season.episode_count} episode{season.episode_count !== 1 ? 's' : ''}
                        {season.air_date ? `  ·  ${season.air_date.slice(0, 4)}` : ''}
                      </Text>
                    </View>
                    <FontAwesome
                      name={isExpanded ? 'chevron-up' : 'chevron-down'}
                      size={12}
                      color={colors.iconSecondary}
                    />
                  </Pressable>

                  {isExpanded && (
                    <View className="border-b border-hairline border-border mb-1">
                      {episodesLoading
                        ? <ActivityIndicator className="my-3" color={accent} />
                        : episodes.map((ep) => (
                            <Pressable
                              key={ep.episode_number}
                              className="flex-row items-center py-2.5 pl-4 pr-1 border-b border-hairline border-border gap-2.5"
                              onPress={() => onPickEpisode(ep)}
                              disabled={searching}
                            >
                              <Text className="text-[13px] w-7 text-right text-text-secondary">
                                {ep.episode_number}
                              </Text>
                              <View className="flex-1">
                                <Text className="text-sm text-text" numberOfLines={1}>
                                  {ep.name}
                                </Text>
                                {ep.air_date && (
                                  <Text className="text-2xs mt-px text-text-dim">{ep.air_date}</Text>
                                )}
                              </View>
                              <FontAwesome name="chevron-right" size={11} color={colors.iconDisabled} />
                            </Pressable>
                          ))
                      }
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* ── Preview stage ─────────────────────────────────────── */}
      {(stage === 'preview' || stage === 'importing') && importData && (
        <ScrollView className="flex-1 p-4" contentContainerStyle={{ padding: 16, gap: 12 }}>
          <Pressable className="flex-row items-center gap-1.5" onPress={() => { setImportData(null); setStage(!usedFastPathRef.current && importData.type === 'tv_episode' ? 'episode' : 'search'); }}>
            <FontAwesome name="chevron-left" size={13} color={accent} />
            <Text className="text-[15px] text-accent">Back</Text>
          </Pressable>

          <View className="flex-row gap-3.5 items-start">
            {posterSource
              ? <Image source={posterSource} className="w-20 h-[120px] rounded-md" />
              : <View className="w-20 h-[120px] rounded-md bg-background-secondary" />
            }
            <View className="flex-1 gap-1">
              <Text className="text-[17px] font-bold text-text">{importData.title}</Text>
              {importData.series && <Text className="text-sm text-text-secondary">{importData.series}</Text>}
              {importData.season != null && <Text className="text-sm text-text-secondary">
                S{importData.season} · E{importData.episode}
              </Text>}
              {(importData.production_date || importData.air_date) && (
                <Text className="text-sm text-text-secondary">
                  {(importData.production_date || importData.air_date)?.slice(0, 4)}
                </Text>
              )}
            </View>
          </View>

          {importData.directors.length > 0 && (
            <Text className="text-[13px] leading-[18px] text-text-dim">
              Directed by {importData.directors.map((d) => d.name).join(', ')}
            </Text>
          )}

          {importData.cast.length > 0 && (
            <Text className="text-[13px] leading-[18px] text-text-dim">
              Cast: {importData.cast.slice(0, 5).map((a) => a.name).join(', ')}
              {importData.cast.length > 5 ? ` +${importData.cast.length - 5} more` : ''}
            </Text>
          )}

          {/* Options */}
          <View className="rounded-[10px] p-1 bg-background-secondary">
            <Pressable className="flex-row items-center gap-3 p-2.5" onPress={() => setImportPoster((v) => !v)}>
              <View className={`w-5 h-5 rounded-[4px] border-[1.5px] items-center justify-center${importPoster ? ' bg-accent border-accent' : ' border-border'}`}>
                {importPoster && <FontAwesome name="check" size={10} color="#fff" />}
              </View>
              <Text className="text-sm text-text">Import poster as cover art</Text>
            </Pressable>
            <Pressable className="flex-row items-center gap-3 p-2.5" onPress={() => setImportPeople((v) => !v)}>
              <View className={`w-5 h-5 rounded-[4px] border-[1.5px] items-center justify-center${importPeople ? ' bg-accent border-accent' : ' border-border'}`}>
                {importPeople && <FontAwesome name="check" size={10} color="#fff" />}
              </View>
              <Text className="text-sm text-text">Import directors & cast</Text>
            </Pressable>
          </View>

          {importError && <Text className="text-[13px] text-danger mb-1">{importError}</Text>}

          <Pressable
            className={`bg-accent py-3.5 rounded-[10px] items-center mt-2${stage === 'importing' ? ' opacity-50' : ''}`}
            onPress={onConfirmImport}
            disabled={stage === 'importing'}
          >
            {stage === 'importing'
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text className="text-white text-base font-semibold">Import</Text>
            }
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

type SheetProps = Omit<TmdbImportContentProps, 'onDone'> & {
  filePath: string | null;
  onClose: () => void;
};

export function TmdbImportSheet({
  mediaId,
  filePath,
  currentTitle,
  currentSeries,
  currentVideoType,
  currentSeason,
  currentEpisode,
  currentTmdbId,
  visible,
  onClose,
}: SheetProps) {
  const colors = useColors();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-background">

        {/* Header */}
        <View className="flex-row items-center justify-between px-5 py-4 border-b border-hairline border-border">
          <View className="flex-1 gap-1">
            <Text className="text-[17px] font-semibold text-text">Import from TMDB</Text>
            {filePath && (
              <Text
                className="text-2xs text-text-dim"
                style={{ fontFamily: 'monospace' as any }}
                numberOfLines={2}
              >
                {filePath}
              </Text>
            )}
          </View>
          <StandardButton
            icon={{ name: 'times', size: 18, color: colors.iconSecondary }}
            onPress={onClose}
            className="pl-3"
          />
        </View>

        <TmdbImportContent
          key={mediaId}
          mediaId={mediaId}
          currentTitle={currentTitle}
          currentSeries={currentSeries}
          currentVideoType={currentVideoType}
          currentSeason={currentSeason}
          currentEpisode={currentEpisode}
          currentTmdbId={currentTmdbId}
          visible={visible}
          onDone={onClose}
        />

      </View>
    </Modal>
  );
}
