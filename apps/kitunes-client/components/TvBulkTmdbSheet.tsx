import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useEffect, useRef, useState } from 'react';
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

import { library, tmdb, videos } from '../lib/api';
import StandardButton from './StandardButton';
import { useColors } from '../lib/useColors';
import { accent } from '../lib/tokens';
import type { MediaItem, TmdbSearchResult } from '../lib/types';
import { useArtworkStore } from '../store/artworkStore';

type Stage = 'search' | 'matching' | 'preview' | 'applying' | 'done';

type MatchRow = {
  localItem: MediaItem;
  season: number;
  episode: number;
  tmdbTitle: string;
  tmdbAirDate: string | null;
  enabled: boolean;
};

type UnmatchedRow = {
  localItem: MediaItem;
  reason: 'missing_numbers' | 'not_found';
};

type Props = {
  visible: boolean;
  onClose: () => void;
  showId: number;
  seriesName: string;
};

function CheckBox({ checked, onToggle }: { checked: boolean; onToggle: () => void }) {
  return (
    <Pressable
      onPress={onToggle}
      className={`w-[22px] h-[22px] rounded-full border-2 items-center justify-center${checked ? ' bg-accent border-accent' : ' border-border'}`}
    >
      {checked && <FontAwesome name="check" size={11} color="#fff" />}
    </Pressable>
  );
}

export function TvBulkTmdbSheet({ visible, onClose, showId, seriesName }: Props) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const bumpArtwork = useArtworkStore((s) => s.bumpVersion);

  const [stage, setStage] = useState<Stage>('search');
  const [query, setQuery] = useState(seriesName);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<TmdbSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedSeries, setSelectedSeries] = useState<TmdbSearchResult | null>(null);

  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [unmatched, setUnmatched] = useState<UnmatchedRow[]>([]);
  const [showUnmatched, setShowUnmatched] = useState(false);

  const [applyProgress, setApplyProgress] = useState({ done: 0, total: 0 });
  const [applyError, setApplyError] = useState<string | null>(null);
  const [doneCount, setDoneCount] = useState(0);

  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) {
      setStage('search');
      setQuery(seriesName);
      setResults([]);
      setSearchError(null);
      setSelectedSeries(null);
      setMatches([]);
      setUnmatched([]);
      setShowUnmatched(false);
      setApplyProgress({ done: 0, total: 0 });
      setApplyError(null);
    }
  }, [visible]);

  useEffect(() => {
    if (visible && seriesName.trim()) {
      runSearch(seriesName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const runSearch = async (q: string) => {
    if (!q.trim()) { setResults([]); return; }
    setSearching(true);
    setSearchError(null);
    try {
      const res = await tmdb.search(q, 'tv');
      setResults(res);
    } catch {
      setSearchError('Search failed. Check server connection.');
    } finally {
      setSearching(false);
    }
  };

  const onQueryChange = (text: string) => {
    setQuery(text);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => runSearch(text), 500);
  };

  const onPickSeries = async (result: TmdbSearchResult) => {
    setSelectedSeries(result);
    setStage('matching');
    setSearchError(null);
    try {
      const localEpisodes = await videos.allEpisodes(showId);

      // Find unique seasons that have both season + episode populated
      const seasonNums = new Set<number>();
      for (const ep of localEpisodes) {
        const s = ep.video_metadata?.season;
        const e = ep.video_metadata?.episode;
        if (s != null && e != null) seasonNums.add(s);
      }

      // Fetch TMDB episodes for all relevant seasons in parallel
      const tmdbMap = new Map<string, { title: string; airDate: string | null }>();
      await Promise.all(
        Array.from(seasonNums).map(async (s) => {
          try {
            const eps = await tmdb.seasonEpisodes(result.tmdb_id, s);
            for (const ep of eps) {
              tmdbMap.set(`${s}x${ep.episode_number}`, { title: ep.name, airDate: ep.air_date });
            }
          } catch {
            // Season not in TMDB — episodes for it will be 'not_found'
          }
        }),
      );

      const newMatches: MatchRow[] = [];
      const newUnmatched: UnmatchedRow[] = [];

      for (const ep of localEpisodes) {
        const s = ep.video_metadata?.season;
        const e = ep.video_metadata?.episode;
        if (s == null || e == null) {
          newUnmatched.push({ localItem: ep, reason: 'missing_numbers' });
          continue;
        }
        const tmdbEp = tmdbMap.get(`${s}x${e}`);
        if (!tmdbEp) {
          newUnmatched.push({ localItem: ep, reason: 'not_found' });
          continue;
        }
        newMatches.push({ localItem: ep, season: s, episode: e, tmdbTitle: tmdbEp.title, tmdbAirDate: tmdbEp.airDate, enabled: true });
      }

      newMatches.sort((a, b) => a.season - b.season || a.episode - b.episode);
      setMatches(newMatches);
      setUnmatched(newUnmatched);
      setStage('preview');
    } catch {
      setSearchError('Failed to fetch episode data. Try again.');
      setStage('search');
    }
  };

  const toggleMatch = (idx: number) => {
    setMatches((prev) => prev.map((m, i) => i === idx ? { ...m, enabled: !m.enabled } : m));
  };

  const setAllEnabled = (enabled: boolean) => {
    setMatches((prev) => prev.map((m) => ({ ...m, enabled })));
  };

  const enabledMatches = matches.filter((m) => m.enabled);

  const onConfirm = async () => {
    setStage('applying');
    setApplyError(null);
    setApplyProgress({ done: 0, total: enabledMatches.length });

    const posterPath = selectedSeries?.poster_url
      ? selectedSeries.poster_url.replace(/^.*\/w\d+/, '')
      : null;

    let done = 0;
    for (const m of enabledMatches) {
      try {
        const year = m.tmdbAirDate ? Number(m.tmdbAirDate.slice(0, 4)) : null;
        await Promise.all([
          library.updateMetadata(m.localItem.id, { title: m.tmdbTitle, ...(year != null && { year }) }),
          library.updateVideoMetadata(m.localItem.id, {
            air_date: m.tmdbAirDate,
            ...(selectedSeries && { tmdb_id: selectedSeries.tmdb_id }),
          }),
          ...(posterPath ? [tmdb.importPoster(m.localItem.id, posterPath).then(() => bumpArtwork(m.localItem.id))] : []),
        ]);
      } catch {
        // Continue on individual failure
      }
      done++;
      setApplyProgress({ done, total: enabledMatches.length });
    }

    queryClient.invalidateQueries({ queryKey: ['video-episodes'] });
    queryClient.invalidateQueries({ queryKey: ['library'] });
    setDoneCount(done);
    setStage('done');
  };

  const canGoBack = stage === 'preview';

  // Render grouped preview list with season headers inline
  const renderPreviewList = () => {
    const rows: React.ReactNode[] = [];
    let currentSeason: number | null = null;
    matches.forEach((m, idx) => {
      if (m.season !== currentSeason) {
        currentSeason = m.season;
        rows.push(
          <Text key={`season-${m.season}`} className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary px-4 pt-3 pb-1">
            Season {m.season}
          </Text>,
        );
      }
      rows.push(
        <Pressable
          key={m.localItem.id}
          className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border"
          onPress={() => toggleMatch(idx)}
        >
          <CheckBox checked={m.enabled} onToggle={() => toggleMatch(idx)} />
          <View className="flex-1 min-w-0">
            <Text className="text-[13px] font-semibold text-text-secondary">
              S{String(m.season).padStart(2, '0')}E{String(m.episode).padStart(2, '0')}
            </Text>
            <Text className="text-[14px] text-text" numberOfLines={1}>{m.tmdbTitle}</Text>
          </View>
          {m.tmdbAirDate && (
            <Text className="text-[12px] text-text-dim shrink-0">{m.tmdbAirDate.slice(0, 4)}</Text>
          )}
        </Pressable>,
      );
    });
    return rows;
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-background">

        {/* Header */}
        <View className="flex-row items-center px-4 pt-12 pb-3 border-b border-hairline border-border">
          <StandardButton
            text="Close"
            onPress={onClose}
            className="mr-3"
            textClassName="text-[16px] text-accent"
          />
          <Text className="flex-1 text-[17px] font-semibold text-text">Bulk TMDB Import</Text>
          {canGoBack && (
            <StandardButton
              text="Back"
              onPress={() => setStage('search')}
              textClassName="text-[16px] text-accent"
            />
          )}
        </View>

        {/* ── Search ─────────────────────────────────────────────── */}
        {stage === 'search' && (
          <View className="flex-1 p-4">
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
                onSubmitEditing={() => runSearch(query)}
              />
              {searching && <ActivityIndicator size="small" color={accent} />}
            </View>

            {searchError && <Text className="text-[13px] text-danger mb-2">{searchError}</Text>}

            <ScrollView className="flex-1" keyboardShouldPersistTaps="handled">
              {results.map((r) => (
                <Pressable
                  key={r.tmdb_id}
                  className="flex-row items-center gap-3 py-2.5 border-b border-hairline border-border"
                  onPress={() => onPickSeries(r)}
                >
                  {r.poster_url
                    ? <Image source={{ uri: r.poster_url }} className="w-11 h-[66px] rounded" />
                    : <View className="w-11 h-[66px] rounded bg-background-secondary" />}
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

        {/* ── Matching (loading) ──────────────────────────────────── */}
        {stage === 'matching' && (
          <View className="flex-1 items-center justify-center gap-3">
            <ActivityIndicator size="large" color={accent} />
            <Text className="text-[15px] text-text-secondary">Matching episodes…</Text>
          </View>
        )}

        {/* ── Preview ─────────────────────────────────────────────── */}
        {stage === 'preview' && (
          <View className="flex-1">
            {/* Summary bar */}
            <View className="flex-row items-center justify-between px-4 py-2.5 border-b border-hairline border-border">
              <Text className="text-sm text-text-secondary">
                {enabledMatches.length} of {matches.length} matched
                {unmatched.length > 0 ? ` · ${unmatched.length} unmatched` : ''}
              </Text>
              <View className="flex-row gap-3">
                <StandardButton text="All" onPress={() => setAllEnabled(true)} textClassName="text-sm text-accent" />
                <StandardButton text="None" onPress={() => setAllEnabled(false)} textClassName="text-sm text-accent" />
              </View>
            </View>

            <ScrollView className="flex-1">
              {renderPreviewList()}

              {/* Unmatched section */}
              {unmatched.length > 0 && (
                <View className="mt-2">
                  <Pressable
                    className="flex-row items-center gap-2 px-4 py-2.5"
                    onPress={() => setShowUnmatched((v) => !v)}
                  >
                    <FontAwesome
                      name={showUnmatched ? 'chevron-down' : 'chevron-right'}
                      size={11}
                      color={colors.iconSecondary}
                    />
                    <Text className="text-sm text-text-secondary">
                      {unmatched.length} episode{unmatched.length !== 1 ? 's' : ''} not matched
                    </Text>
                  </Pressable>
                  {showUnmatched && unmatched.map((u) => (
                    <View key={u.localItem.id} className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border opacity-50">
                      <View className="w-[22px] h-[22px] rounded-full border-2 border-border" />
                      <View className="flex-1 min-w-0">
                        {u.localItem.video_metadata?.season != null && u.localItem.video_metadata?.episode != null ? (
                          <Text className="text-[13px] font-semibold text-text-secondary">
                            S{String(u.localItem.video_metadata.season).padStart(2, '0')}E{String(u.localItem.video_metadata.episode).padStart(2, '0')}
                          </Text>
                        ) : null}
                        <Text className="text-[14px] text-text" numberOfLines={1}>
                          {u.localItem.title ?? 'Unknown'}
                        </Text>
                        <Text className="text-[12px] text-text-dim">
                          {u.reason === 'missing_numbers' ? 'No season/episode numbers' : 'Not found in TMDB'}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              <View className="h-4" />
            </ScrollView>

            {/* Confirm button */}
            <View className="p-4 pb-8 border-t border-hairline border-border">
              {applyError && <Text className="text-[13px] text-danger mb-2">{applyError}</Text>}
              <Pressable
                className={`bg-accent py-3.5 rounded-[10px] items-center${enabledMatches.length === 0 ? ' opacity-40' : ''}`}
                onPress={onConfirm}
                disabled={enabledMatches.length === 0}
              >
                <Text className="text-white text-base font-semibold">
                  Import {enabledMatches.length} Episode{enabledMatches.length !== 1 ? 's' : ''}
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* ── Applying ────────────────────────────────────────────── */}
        {stage === 'applying' && (
          <View className="flex-1 items-center justify-center gap-4 p-8">
            <ActivityIndicator size="large" color={accent} />
            <Text className="text-[17px] font-semibold text-text">Importing…</Text>
            <Text className="text-[15px] text-text-secondary">
              {applyProgress.done} / {applyProgress.total}
            </Text>
          </View>
        )}

        {/* ── Done ────────────────────────────────────────────────── */}
        {stage === 'done' && (
          <View className="flex-1 items-center justify-center gap-3 p-8">
            <FontAwesome name="check-circle" size={48} color={accent} />
            <Text className="text-[17px] font-semibold text-text text-center">
              {doneCount} episode{doneCount !== 1 ? 's' : ''} updated
            </Text>
            {unmatched.length > 0 && (
              <Text className="text-[14px] text-text-secondary text-center">
                {unmatched.length} couldn't be matched
              </Text>
            )}
            <Pressable className="mt-4 px-8 py-3 rounded-[10px] bg-accent" onPress={onClose}>
              <Text className="text-white text-base font-semibold">Done</Text>
            </Pressable>
          </View>
        )}

      </View>
    </Modal>
  );
}
