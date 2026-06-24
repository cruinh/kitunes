import FontAwesome from '@expo/vector-icons/FontAwesome';
import { AddToPlaylistSheet } from '@/components/AddToPlaylistSheet';
import { TmdbImportSheet } from '@/components/TmdbImportSheet';
import { CoverArt } from '@/components/CoverArt';
import { PersonPickerSheet } from '@/components/PersonPickerSheet';
import { TimingEditor } from '@/components/TimingEditor';
import { TagInput } from '@/components/TagInput';
import { SegmentedControl } from '@/components/SegmentedControl';
import { showAlert } from '@/lib/alert';
import { artwork, chapters as chaptersApi, groups, hls, library, transcode } from '@/lib/api';
import type { LyricLine } from '@/lib/types';
import { SettingsButton } from '@/components/SettingsButton';
import { startPlayback } from '@/lib/playbackUtils';
import { displayTitle } from '@/lib/displayTitle';
import type { AudioMetadata, MediaItem, MediaStreamRecord, TranscodeJob, TranscodeQuality, VideoMetadata, VideoType } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { useArtworkStore } from '@/store/artworkStore';
import { usePlaybackStore } from '@/store/playbackStore';
import { useUiStore } from '@/store/uiStore';
import { useVideoPrefsStore } from '@/store/videoPrefsStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { accent } from '@/lib/tokens';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

// ─── Field components ────────────────────────────────────────────────────────

function SectionHeader({ title }: { title: string }) {
  return (
    <Text className="text-[13px] font-semibold uppercase tracking-[0.8px] mt-2 mb-1 text-text-secondary">
      {title}
    </Text>
  );
}

function MetaField({ label, value, editing, onChangeText, placeholder, keyboardType, multiline }: {
  label: string;
  value: string;
  editing: boolean;
  onChangeText?: (t: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric';
  multiline?: boolean;
}) {
  const colors = useColors();
  return (
    <View className="gap-1">
      <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">{label}</Text>
      {editing ? (
        <TextInput
          className={`border border-border rounded-lg px-3 py-2.5 text-[15px] text-text bg-background-secondary${multiline ? ' min-h-[80px]' : ''}`}
          style={multiline ? { textAlignVertical: 'top' } : undefined}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder ?? label}
          placeholderTextColor={colors.textDim}
          keyboardType={keyboardType ?? 'default'}
          autoCapitalize="none"
          autoCorrect={false}
          multiline={multiline}
        />
      ) : (
        <Text className="text-[15px] py-1 text-text">
          {value || <Text className="text-text-dim">—</Text>}
        </Text>
      )}
    </View>
  );
}

// ─── People section ──────────────────────────────────────────────────────────

const AUDIO_ROLES = ['Composer', 'Lyricist', 'Producer', 'Performer'];
const VIDEO_ROLES = ['Director', 'Writer', 'Actor'];

function PeopleSection({ mediaId, type, editing }: { mediaId: number; type: 'audio' | 'video'; editing: boolean }) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const roles = type === 'audio' ? AUDIO_ROLES : VIDEO_ROLES;
  const [pickerRole, setPickerRole] = useState<string | null>(null);

  const peopleQuery = useQuery({
    queryKey: ['media-people', mediaId],
    queryFn: () => library.getPeople(mediaId),
  });

  const removePerson = useMutation({
    mutationFn: (entryId: number) => library.removePerson(mediaId, entryId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['media-people', mediaId] }),
  });

  if (peopleQuery.isLoading) return <ActivityIndicator className="my-2" />;

  const attached = peopleQuery.data ?? [];
  const hasAny = attached.length > 0;
  if (!hasAny && !editing) return null;

  return (
    <>
      {roles.map((role) => {
        const forRole = attached.filter((p) => p.role.toLowerCase() === role.toLowerCase());
        if (!editing && forRole.length === 0) return null;
        return (
          <View key={role} className="gap-1.5 mb-1">
            <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">{role}</Text>
            {forRole.map((p) => (
              <View key={p.entry_id} className="flex-row items-center justify-between py-2 px-3 rounded-lg border border-border bg-background-secondary">
                <Text className="text-[15px] text-text">{p.display_name}</Text>
                {editing && (
                  <Pressable
                    onPress={() => removePerson.mutate(p.entry_id)}
                    hitSlop={8}
                    disabled={removePerson.isPending}
                  >
                    <FontAwesome name="times" size={14} color={colors.iconSecondary} />
                  </Pressable>
                )}
              </View>
            ))}
            {editing && (
              <Pressable className="flex-row items-center gap-1.5 py-1.5" onPress={() => setPickerRole(role)}>
                <FontAwesome name="plus" size={12} color={accent} />
                <Text className="text-sm text-accent">Add {role}</Text>
              </Pressable>
            )}
          </View>
        );
      })}

      <PersonPickerSheet
        visible={pickerRole !== null}
        mediaId={mediaId}
        role={pickerRole ?? ''}
        onClose={() => setPickerRole(null)}
      />
    </>
  );
}

// ─── Video playback section ───────────────────────────────────────────────────

const IMAGE_SUBTITLE_CODECS = new Set([
  'hdmv_pgs_subtitle', 'dvdsub', 'dvb_subtitle', 'xsub', // image-based
  'ass', 'ssa',                                            // styled text — server burns these in rather than extracting VTT
]);

function streamLabel(s: MediaStreamRecord): string {
  if (s.title && s.language) return `${s.title} (${s.language})`;
  if (s.title) return s.title;
  if (s.language) return s.language;
  return `Track ${s.type_index + 1}`;
}

function jobVersionLabel(
  job: TranscodeJob,
  streams: { audio: MediaStreamRecord[]; subtitle: MediaStreamRecord[] } | undefined,
): string {
  const audioTrack = streams?.audio.find((s) => s.stream_index === job.audio_stream_index);
  const parts = [audioTrack ? streamLabel(audioTrack) : `Audio ${job.audio_stream_index + 1}`];
  if (job.subtitle_stream_index !== null) {
    const subTrack = streams?.subtitle.find((s) => s.stream_index === job.subtitle_stream_index);
    parts.push(subTrack ? streamLabel(subTrack) : `Subs ${job.subtitle_stream_index + 1}`);
  }
  parts.push(job.quality.charAt(0).toUpperCase() + job.quality.slice(1));
  if (job.max_resolution !== null) parts.push(`${job.max_resolution}p`);
  return parts.join('  ·  ');
}

function TrackPicker({ label, tracks, selected, onSelect }: {
  label: string;
  tracks: MediaStreamRecord[];
  selected: number | null;
  onSelect: (streamIndex: number | null) => void;
}) {
  const options: { value: number | null; label: string }[] = [
    { value: null, label: 'Default' },
    ...tracks.map((t) => ({ value: t.stream_index as number | null, label: streamLabel(t) })),
  ];
  return <SegmentedControl label={label} options={options} value={selected} onChange={onSelect} />;
}

function SubtitlePicker({ tracks, selected, onSelect }: {
  tracks: MediaStreamRecord[];
  selected: number | null;
  onSelect: (streamIndex: number | null) => void;
}) {
  const options: { value: number | null; label: string }[] = [
    { value: null, label: 'None' },
    ...tracks.map((t) => ({ value: t.stream_index as number | null, label: streamLabel(t) })),
  ];
  return <SegmentedControl label="Subtitles" options={options} value={selected} onChange={onSelect} />;
}

// ─── Video type picker ────────────────────────────────────────────────────────

const VIDEO_TYPES: VideoType[] = ['Movie', 'TV Episode', 'Other'];

function VideoTypePicker({ value, editing, onChange }: {
  value: VideoType | null;
  editing: boolean;
  onChange?: (v: VideoType | null) => void;
}) {
  return (
    <View className="gap-1">
      <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">Type</Text>
      {editing ? (
        <SegmentedControl
          options={VIDEO_TYPES.map((t) => ({ value: t, label: t }))}
          value={value}
          onChange={(t) => onChange?.(value === t ? null : t)}
        />
      ) : (
        <Text className="text-[15px] py-1 text-text">
          {value ?? <Text className="text-text-dim">—</Text>}
        </Text>
      )}
    </View>
  );
}

/** True if the browser can likely decode this file without transcoding. */
function isDirectPlayCompatible(item: MediaItem): boolean {
  if (item.mime_type === 'video/ogg') return true;
  return item.mime_type === 'video/mp4' && item.video_metadata?.video_codec === 'h264';
}

const DIRECT_PLAY_INFO =
  'Direct play requires a browser-compatible format — standard H.264 MP4 or Ogg Video. ' +
  'MKV, HEVC, Hi10P, and other formats must be transcoded first via Prepare for Playback.';

function VideoPlaybackSection({ data, onAddToPlaylist, onImportFromTmdb }: { data: MediaItem; onAddToPlaylist: () => void; onImportFromTmdb: () => void }) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const setQueue = usePlaybackStore((s) => s.setQueue);
  const setPrefs = useVideoPrefsStore((s) => s.setPrefs);

  const [selectedAudio, setSelectedAudio] = useState<number | null>(null);
  const [selectedSubtitle, setSelectedSubtitle] = useState<number | null>(null);
  const [selectedQuality, setSelectedQuality] = useState<TranscodeQuality>('medium');
  const [selectedMaxRes, setSelectedMaxRes] = useState<number | null>(null);

  const streamsQuery = useQuery({
    queryKey: ['streams', data.id],
    queryFn: () => transcode.getStreams(data.id),
  });

  const jobsQuery = useQuery({
    queryKey: ['transcode-jobs', data.id],
    queryFn: () => transcode.listJobs(data.id),
    refetchInterval: (query) => {
      const jobs = query.state.data ?? [];
      return jobs.some((j) => j.status === 'pending' || j.status === 'running') ? 2000 : false;
    },
  });

  const streams = streamsQuery.data;
  const jobs: TranscodeJob[] = jobsQuery.data ?? [];

  const effectiveAudioIndex = selectedAudio ?? streams?.audio[0]?.stream_index ?? null;

  const matchingJob = effectiveAudioIndex !== null
    ? jobs.find((j) =>
        j.audio_stream_index === effectiveAudioIndex &&
        (selectedSubtitle === null
          ? j.subtitle_stream_index === null
          : j.subtitle_stream_index === selectedSubtitle) &&
        (j.quality ?? 'medium') === selectedQuality &&
        (j.max_resolution ?? null) === selectedMaxRes
      ) ?? null
    : null;

  const startMutation = useMutation({
    mutationFn: () => {
      const audioStreamIndex = effectiveAudioIndex!;
      const subtitleTrack = selectedSubtitle !== null
        ? streams?.subtitle.find((s) => s.stream_index === selectedSubtitle) ?? null
        : null;
      return transcode.start(data.id, {
        audio_stream_index: audioStreamIndex,
        subtitle_stream_index: subtitleTrack?.stream_index ?? null,
        subtitle_type_index: subtitleTrack?.type_index ?? null,
        quality: selectedQuality,
        max_resolution: selectedMaxRes,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transcode-jobs', data.id] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (jobId: number) => transcode.deleteJob(jobId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transcode-jobs', data.id] });
    },
  });

  const [hlsStarting, setHlsStarting] = useState(false);
  const [hlsError, setHlsError] = useState<string | null>(null);
  const [hlsResolution, setHlsResolution] = useState<number | null>(null);
  const [hlsAudio, setHlsAudio] = useState<number | null>(null);
  const [hlsSubtitle, setHlsSubtitle] = useState<number | null>(null);
  const [hlsBurnSubtitle, setHlsBurnSubtitle] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'ffmpeg' | 'hls'>('hls');

  // Restore saved prefs once when streams data first loads.
  const prefsApplied = useRef(false);
  useEffect(() => {
    if (prefsApplied.current || !streamsQuery.data) return;
    prefsApplied.current = true;
    const saved = useVideoPrefsStore.getState().prefs[data.id];
    if (!saved) return;
    const audioIndices = new Set(streamsQuery.data.audio.map((t) => t.stream_index));
    const subtitleIndices = new Set(streamsQuery.data.subtitle.map((t) => t.stream_index));
    if (saved.ffmpegAudio !== undefined && (saved.ffmpegAudio === null || audioIndices.has(saved.ffmpegAudio)))
      setSelectedAudio(saved.ffmpegAudio);
    if (saved.ffmpegSubtitle !== undefined && (saved.ffmpegSubtitle === null || subtitleIndices.has(saved.ffmpegSubtitle)))
      setSelectedSubtitle(saved.ffmpegSubtitle);
    if (saved.ffmpegQuality !== undefined) setSelectedQuality(saved.ffmpegQuality);
    if (saved.ffmpegMaxRes !== undefined) setSelectedMaxRes(saved.ffmpegMaxRes);
    if (saved.hlsResolution !== undefined) setHlsResolution(saved.hlsResolution);
    if (saved.hlsAudio !== undefined && (saved.hlsAudio === null || audioIndices.has(saved.hlsAudio)))
      setHlsAudio(saved.hlsAudio);
    if (saved.hlsSubtitle !== undefined && (saved.hlsSubtitle === null || subtitleIndices.has(saved.hlsSubtitle)))
      setHlsSubtitle(saved.hlsSubtitle);
    if (saved.hlsBurnSubtitle !== undefined && (saved.hlsBurnSubtitle === null || subtitleIndices.has(saved.hlsBurnSubtitle)))
      setHlsBurnSubtitle(saved.hlsBurnSubtitle);
  }, [streamsQuery.data]);

  const playHls = async () => {
    setHlsStarting(true);
    setHlsError(null);
    try {
      const { session_id, subtitle_stream_indices = [] } = await hls.start(data.id, {
        max_resolution: hlsResolution,
        audio_stream_index: hlsAudio,
        burn_subtitle_index: hlsBurnSubtitle,
      });
      const manifestUrl = hls.manifestUrl(session_id);
      // When burning in a subtitle it's already in the video — don't also load a VTT track.
      const initialSubtitleIndex = hlsBurnSubtitle !== null
        ? null
        : (hlsSubtitle !== null && subtitle_stream_indices.includes(hlsSubtitle)
          ? hlsSubtitle
          : null);
      setPrefs(data.id, { hlsResolution, hlsAudio, hlsSubtitle, hlsBurnSubtitle });
      startPlayback(() => {
        setQueue([{
          ...data,
          _playbackUrl: manifestUrl,
          _subtitleStreamIndices: subtitle_stream_indices,
          _subtitleStreamIndex: initialSubtitleIndex,
          _burnSubtitleIndex: hlsBurnSubtitle,
          _audioStreamIndex: hlsAudio,
          _maxResolution: hlsResolution,
        }]);
        useUiStore.getState().openNowPlaying();
        library.markPlayed(data.id).catch(() => {});
      }, data.id);
    } catch (err) {
      setHlsError(err instanceof Error ? err.message : 'Failed to start stream');
    } finally {
      setHlsStarting(false);
    }
  };

  const playDirect = () => {
    setPrefs(data.id, { ffmpegAudio: effectiveAudioIndex, ffmpegSubtitle: selectedSubtitle, ffmpegQuality: selectedQuality, ffmpegMaxRes: selectedMaxRes });
    startPlayback(() => {
      setQueue([data]);
      useUiStore.getState().openNowPlaying();
      library.markPlayed(data.id).catch(() => {});
    }, data.id);
  };

  const playPrepared = (job: TranscodeJob) => {
    setPrefs(data.id, { ffmpegAudio: effectiveAudioIndex, ffmpegSubtitle: selectedSubtitle, ffmpegQuality: selectedQuality, ffmpegMaxRes: selectedMaxRes });
    startPlayback(() => {
      setQueue([{ ...data, _playbackUrl: transcode.url(job.id) }]);
      useUiStore.getState().openNowPlaying();
      library.markPlayed(data.id).catch(() => {});
    }, data.id);
  };

  if (streamsQuery.isLoading) {
    return <ActivityIndicator className="my-3" />;
  }

  const hasAudio = (streams?.audio.length ?? 0) > 0;
  const hasSubtitle = (streams?.subtitle.length ?? 0) > 0;
  const compatible = isDirectPlayCompatible(data);

  if (!hasAudio && !hasSubtitle) {
    return (
      <View className="gap-2.5 mb-1">
        <Pressable className="py-3.5 rounded-[10px] items-center bg-accent" onPress={playDirect}>
          <Text className="text-white text-base font-semibold">Play</Text>
        </Pressable>
        {!compatible && (
          <Pressable onPress={() => showAlert('Direct Play', DIRECT_PLAY_INFO)}>
            <Text className="text-xs text-accent text-center">why?</Text>
          </Pressable>
        )}
        <Pressable className="py-3.5 rounded-[10px] items-center bg-background-elevated" onPress={onAddToPlaylist}>
          <Text className="text-base font-semibold text-text">Add to Playlist</Text>
        </Pressable>
      </View>
    );
  }

  const jobDone = matchingJob?.status === 'done';
  const jobActive = matchingJob?.status === 'pending' || matchingJob?.status === 'running';
  const jobError = matchingJob?.status === 'error';

  const canDirectPlay = compatible && selectedSubtitle === null;
  const shouldShowPlay = jobDone || canDirectPlay;

  return (
    <View className="gap-2.5 mb-1">
      <View className="flex-row rounded-[10px] border-hairline border-border overflow-hidden">
        <Pressable
          className={`flex-1 flex-row items-center justify-center py-[9px] gap-1.5${activeTab === 'ffmpeg' ? ' bg-accent' : ''}`}
          onPress={() => setActiveTab('ffmpeg')}
        >
          <Text className={`text-[13px] font-semibold${activeTab === 'ffmpeg' ? ' text-white' : ' text-text-secondary'}`}>
            Standard
          </Text>
        </Pressable>
        <Pressable
          className={`flex-1 flex-row items-center justify-center py-[9px] gap-1.5${activeTab === 'hls' ? ' bg-accent' : ''}`}
          onPress={() => setActiveTab('hls')}
        >
          <Text className={`text-[13px] font-semibold${activeTab === 'hls' ? ' text-white' : ' text-text-secondary'}`}>
            Stream
          </Text>
          <View
            className="rounded-[4px] px-[5px] py-[1px]"
            style={{ backgroundColor: activeTab === 'hls' ? 'rgba(255,255,255,0.22)' : accent }}
          >
            <Text className="text-[10px] font-bold text-white tracking-[0.3px]">Beta</Text>
          </View>
        </Pressable>
      </View>

      {activeTab === 'ffmpeg' && (
        <View className="gap-2.5">
          {shouldShowPlay && (
            <Pressable
              className="py-3.5 rounded-[10px] items-center bg-accent"
              onPress={() => (jobDone ? playPrepared(matchingJob!) : playDirect())}
            >
              <Text className="text-white text-base font-semibold">Play</Text>
            </Pressable>
          )}

          <View className="rounded-xl border border-border p-3 gap-3">
            {jobs.filter((j) => j.status === 'done').length > 0 && (
              <View className="gap-1.5">
                <SectionHeader title="Transcoded Versions" />
                {jobs.filter((j) => j.status === 'done').map((job) => {
                  const isSelected = matchingJob?.id === job.id;
                  return (
                    <Pressable
                      key={job.id}
                      className={`flex-row items-center justify-between py-2.5 px-3 rounded-lg border-hairline gap-2${isSelected ? ' bg-accent border-accent' : ' bg-background-secondary border-border'}`}
                      onPress={() => {
                        setSelectedAudio(job.audio_stream_index);
                        setSelectedSubtitle(job.subtitle_stream_index);
                        setSelectedQuality(job.quality);
                        setSelectedMaxRes(job.max_resolution);
                      }}
                    >
                      <Text className={`text-[13px] flex-1${isSelected ? ' text-white' : ' text-text'}`} numberOfLines={1}>
                        {jobVersionLabel(job, streams)}
                      </Text>
                      <Pressable
                        hitSlop={8}
                        onPress={() => deleteMutation.mutate(job.id)}
                        disabled={deleteMutation.isPending}
                      >
                        <FontAwesome name="trash" size={13} color={isSelected ? 'rgba(255,255,255,0.7)' : colors.iconSecondary} />
                      </Pressable>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {hasAudio && (
              <TrackPicker
                label="Audio Track"
                tracks={streams!.audio}
                selected={selectedAudio}
                onSelect={setSelectedAudio}
              />
            )}
            {hasSubtitle && (
              <SubtitlePicker
                tracks={streams!.subtitle}
                selected={selectedSubtitle}
                onSelect={setSelectedSubtitle}
              />
            )}

            <SegmentedControl
              label="Quality"
              options={(['high', 'medium', 'low'] as TranscodeQuality[]).map((q) => ({
                value: q,
                label: q.charAt(0).toUpperCase() + q.slice(1),
              }))}
              value={selectedQuality}
              onChange={setSelectedQuality}
            />

            <SegmentedControl
              label="Max Resolution"
              options={([null, 1080, 720, 480] as (number | null)[]).map((res) => ({
                value: res,
                label: res == null ? 'Original' : `${res}p`,
              }))}
              value={selectedMaxRes}
              onChange={setSelectedMaxRes}
            />

            {effectiveAudioIndex !== null && (
              <View className="gap-2">
                {jobDone && (
                  <View className="flex-row items-center gap-2">
                    <FontAwesome name="check-circle" size={14} color="#30d158" />
                    <Text className="text-sm text-text-secondary">Ready to play</Text>
                    <Pressable hitSlop={8} onPress={() => deleteMutation.mutate(matchingJob!.id)} disabled={deleteMutation.isPending}>
                      <FontAwesome name="trash" size={13} color={colors.iconSecondary} />
                    </Pressable>
                  </View>
                )}
                {jobActive && (
                  <View className="flex-row items-center gap-2">
                    <ActivityIndicator size="small" color={accent} />
                    <Text className="text-sm text-text-secondary">
                      Transcoding… {Math.round((matchingJob!.progress ?? 0) * 100)}%
                    </Text>
                    <Pressable hitSlop={8} onPress={() => deleteMutation.mutate(matchingJob!.id)} disabled={deleteMutation.isPending}>
                      <FontAwesome name="times" size={14} color={colors.iconSecondary} />
                    </Pressable>
                  </View>
                )}
                {jobError && (
                  <View className="flex-row items-center gap-2">
                    <FontAwesome name="exclamation-circle" size={14} color="#ff453a" />
                    <Text className="text-sm text-danger flex-1">Transcode failed</Text>
                    <Pressable hitSlop={8} onPress={() => deleteMutation.mutate(matchingJob!.id)} disabled={deleteMutation.isPending}>
                      <FontAwesome name="trash" size={13} color={colors.iconSecondary} />
                    </Pressable>
                  </View>
                )}
              </View>
            )}

            {startMutation.isPending && (
              <View className="flex-row items-center gap-2">
                <ActivityIndicator size="small" color={accent} />
                <Text className="text-sm text-text-secondary">Starting…</Text>
              </View>
            )}

            {!shouldShowPlay && effectiveAudioIndex !== null && !jobActive && !startMutation.isPending && (
              <View className="gap-1.5">
                {jobError ? (
                  <Pressable
                    className="py-3.5 rounded-[10px] items-center bg-accent"
                    onPress={() => startMutation.mutate()}
                    disabled={startMutation.isPending}
                  >
                    <Text className="text-white text-base font-semibold">Retry</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    className="py-3.5 rounded-[10px] items-center bg-accent"
                    onPress={() => startMutation.mutate()}
                  >
                    <Text className="text-white text-base font-semibold">Prepare for Playback</Text>
                  </Pressable>
                )}
                {!compatible && (
                  <Pressable hitSlop={8} onPress={() => showAlert('Direct Play', DIRECT_PLAY_INFO)}>
                    <Text className="text-xs text-accent text-center">why?</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        </View>
      )}

      {activeTab === 'hls' && (
        <View className="rounded-xl border border-border p-3 gap-3">
          <SegmentedControl
            label="Resolution"
            options={([null, 1080, 720, 480] as (number | null)[]).map((res) => ({
              value: res,
              label: res == null ? 'Original' : `${res}p`,
            }))}
            value={hlsResolution}
            onChange={setHlsResolution}
          />

          {hasAudio && (
            <TrackPicker label="Audio" tracks={streams!.audio} selected={hlsAudio} onSelect={setHlsAudio} />
          )}

          {hasSubtitle && (() => {
            const textSubs = streams!.subtitle.filter((t) => !IMAGE_SUBTITLE_CODECS.has(t.codec_name ?? ''));
            const imageSubs = streams!.subtitle.filter((t) => IMAGE_SUBTITLE_CODECS.has(t.codec_name ?? ''));
            type SubKey = `overlay-${number}` | `burn-${number}` | 'none';
            const activeKey: SubKey = hlsBurnSubtitle !== null ? `burn-${hlsBurnSubtitle}` : hlsSubtitle !== null ? `overlay-${hlsSubtitle}` : 'none';
            const options: { value: SubKey; label: string }[] = [
              { value: 'none', label: 'None' },
              ...textSubs.map((t) => ({ value: `overlay-${t.stream_index}` as SubKey, label: streamLabel(t) })),
              ...imageSubs.map((t) => ({ value: `burn-${t.stream_index}` as SubKey, label: `${streamLabel(t)} · burn in` })),
            ];
            const handleChange = (key: SubKey) => {
              if (key === 'none') { setHlsSubtitle(null); setHlsBurnSubtitle(null); }
              else if (key.startsWith('overlay-')) { setHlsSubtitle(Number(key.slice(8))); setHlsBurnSubtitle(null); }
              else { setHlsBurnSubtitle(Number(key.slice(5))); setHlsSubtitle(null); }
            };
            return (
              <View className="gap-1.5">
                <SegmentedControl<SubKey,> label="Subtitles" options={options} value={activeKey} onChange={handleChange} />
                {hlsBurnSubtitle !== null && (
                  <Text className="text-2xs text-text-secondary">Subtitle will be permanently rendered into the video.</Text>
                )}
              </View>
            );
          })()}

          <View className="gap-1.5">
            <Pressable
              className={`py-3.5 rounded-[10px] items-center bg-accent${hlsStarting ? ' opacity-50' : ''}`}
              onPress={playHls}
              disabled={hlsStarting}
            >
              {hlsStarting
                ? <ActivityIndicator size="small" color="#fff" />
                : <Text className="text-white text-base font-semibold">Stream</Text>}
            </Pressable>
            {hlsError && <Text className="text-[13px] text-danger text-center">{hlsError}</Text>}
          </View>
        </View>
      )}

      <Pressable className="py-3.5 rounded-[10px] items-center bg-background-elevated" onPress={onAddToPlaylist}>
        <Text className="text-base font-semibold text-text">Add to Playlist</Text>
      </Pressable>
      <Pressable className="py-3.5 rounded-[10px] items-center bg-background-elevated" onPress={onImportFromTmdb}>
        <Text className="text-base font-semibold text-text">Import from TMDB</Text>
      </Pressable>
    </View>
  );
}

function execCommandCopy(text: string) {
  const el = document.createElement('textarea');
  el.value = text;
  el.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
  document.body.appendChild(el);
  el.focus();
  el.select();
  // @ts-ignore — deprecated but correct clipboard fallback for older browsers
  document.execCommand('copy');
  document.body.removeChild(el);
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const numId = Number(id);
  const colors = useColors();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const setQueue = usePlaybackStore((s) => s.setQueue);

  const position = usePlaybackStore((s) => s.position);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tmdbOpen, setTmdbOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [timingEditorOpen, setTimingEditorOpen] = useState(false);
  const bumpArtwork = useArtworkStore((s) => s.bumpVersion);
  const coverArtRevision = useArtworkStore((s) => s.versions[numId] ?? 0);
  const [coverArtPending, setCoverArtPending] = useState(false);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [year, setYear] = useState('');
  const [showYear, setShowYear] = useState(false);
  const [genre, setGenre] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [discNumber, setDiscNumber] = useState('');
  const [albumArtist, setAlbumArtist] = useState('');
  const [videoType, setVideoType] = useState<VideoType | null>(null);
  const [series, setSeries] = useState('');
  const [season, setSeason] = useState('');
  const [episode, setEpisode] = useState('');
  const [rating, setRating] = useState('');
  const [airDate, setAirDate] = useState('');
  const [productionDate, setProductionDate] = useState('');
  const [resolution, setResolution] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['library', numId],
    queryFn: () => library.list().then((items) => items.find((i) => i.id === numId)),
  });

  const lyricsQuery = useQuery({
    queryKey: ['lyrics', numId],
    queryFn: () => library.getLyrics(numId),
    enabled: data?.type === 'audio',
  });

  const timedLyricsQuery = useQuery({
    queryKey: ['timed-lyrics', numId],
    queryFn: () => library.getTimedLyrics(numId),
    enabled: data?.type === 'audio',
  });

  const chaptersQuery = useQuery({
    queryKey: ['chapters', numId],
    queryFn: () => chaptersApi.list(numId),
    enabled: data?.type === 'video',
  });

  const allTagsQuery = useQuery({
    queryKey: ['all-tags'],
    queryFn: () => library.listAllTags(),
  });

  const groupQuery = useQuery({
    queryKey: ['library-groups', data?.group_id],
    queryFn: () => groups.get(data!.group_id!),
    enabled: data?.group_id != null,
  });

  const generateChapters = useMutation({
    mutationFn: () => chaptersApi.generate(numId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['chapters', numId] }),
  });

  const importTimedLyrics = useMutation({
    mutationFn: () => library.importTimedLyrics(numId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['timed-lyrics', numId] }),
  });

  const clearTimedLyrics = useMutation({
    mutationFn: () => library.updateTimedLyrics(numId, null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['timed-lyrics', numId] }),
  });

  const saveTimedLyrics = useMutation({
    mutationFn: (lines: LyricLine[]) =>
      library.updateTimedLyrics(numId, lines.length > 0 ? lines : null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['timed-lyrics', numId] });
      setTimingEditorOpen(false);
    },
  });

  const resetFields = (item: typeof data) => {
    if (!item) return;
    setTitle(item.title ?? '');
    setArtist(item.artist ?? '');
    setAlbum(item.album ?? '');
    setYear(item.year != null ? String(item.year) : '');
    setShowYear(item.show_year ?? false);
    setTags(item.tags ?? []);
    if (item.audio_metadata) {
      const am = item.audio_metadata;
      setGenre(am.genre ?? '');
      setTrackNumber(am.track_number != null ? String(am.track_number) : '');
      setDiscNumber(am.disc_number != null ? String(am.disc_number) : '');
      setAlbumArtist(am.album_artist ?? '');
    }
    if (item.video_metadata) {
      const vm = item.video_metadata;
      setVideoType(vm.video_type ?? null);
      setSeries(vm.series ?? '');
      setSeason(vm.season != null ? String(vm.season) : '');
      setEpisode(vm.episode != null ? String(vm.episode) : '');
      setRating(vm.rating ?? '');
      setAirDate(vm.air_date ?? '');
      setProductionDate(vm.production_date ?? '');
      setResolution(vm.resolution ?? '');
    }
  };

  useEffect(() => { resetFields(data); }, [data]);

  useEffect(() => {
    setLyrics(lyricsQuery.data?.lyrics ?? '');
  }, [lyricsQuery.data]);

  const saveCore = useMutation({ mutationFn: () => library.updateMetadata(numId, { title: title.trim() || undefined, artist: artist.trim() || undefined, album: album.trim() || undefined, year: year.trim() ? Number(year.trim()) : null, show_year: showYear }) });
  const saveAudio = useMutation({ mutationFn: () => library.updateAudioMetadata(numId, { genre: genre.trim() || null, track_number: trackNumber.trim() ? Number(trackNumber) : null, disc_number: discNumber.trim() ? Number(discNumber) : null, album_artist: albumArtist.trim() || null } satisfies Partial<AudioMetadata>) });
  const saveVideo = useMutation({ mutationFn: () => library.updateVideoMetadata(numId, { video_type: videoType, series: series.trim() || null, season: season.trim() ? Number(season) : null, episode: episode.trim() ? Number(episode) : null, rating: rating.trim() || null, air_date: airDate.trim() || null, production_date: productionDate.trim() || null } satisfies Partial<VideoMetadata>) });
  const saveLyrics = useMutation({ mutationFn: () => library.updateLyrics(numId, lyrics.trim() || null) });
  const saveTags = useMutation({ mutationFn: () => library.updateTags(numId, tags) });

  const isPending = saveCore.isPending || saveAudio.isPending || saveVideo.isPending || saveLyrics.isPending || saveTags.isPending;
  const isSaveError = saveCore.isError || saveAudio.isError || saveVideo.isError || saveLyrics.isError || saveTags.isError;

  const handleSave = async () => {
    const calls: Promise<unknown>[] = [saveCore.mutateAsync(), saveTags.mutateAsync()];
    if (data?.type === 'audio') calls.push(saveAudio.mutateAsync(), saveLyrics.mutateAsync());
    if (data?.type === 'video') calls.push(saveVideo.mutateAsync());
    await Promise.all(calls);
    queryClient.invalidateQueries({ queryKey: ['library'] });
    queryClient.invalidateQueries({ queryKey: ['library-groups'] });
    queryClient.invalidateQueries({ queryKey: ['lyrics', numId] });
    queryClient.invalidateQueries({ queryKey: ['all-tags'] });
    setEditing(false);
  };

  const handleCancel = () => {
    resetFields(data);
    setLyrics(lyricsQuery.data?.lyrics ?? '');
    setEditing(false);
  };

  const pickCoverArt = () => {
    if (typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setCoverArtPending(true);
      try {
        await artwork.update(numId, file);
        bumpArtwork(numId);
      } finally {
        setCoverArtPending(false);
      }
    };
    input.click();
  };

  const revertCoverArt = async () => {
    setCoverArtPending(true);
    try {
      await artwork.revert(numId);
      bumpArtwork(numId);
    } finally {
      setCoverArtPending(false);
    }
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: editing ? () => (
        <Pressable onPress={handleCancel} hitSlop={8} className="px-2">
          <Text className="text-[16px] text-accent">Cancel</Text>
        </Pressable>
      ) : undefined,
      headerRight: () => editing ? (
        <Pressable
          onPress={handleSave}
          hitSlop={8}
          className={`px-2${isPending ? ' opacity-50' : ''}`}
          disabled={isPending}
        >
          {isPending
            ? <ActivityIndicator size="small" color={accent} />
            : <Text className="text-[16px] font-semibold text-accent">Save</Text>}
        </Pressable>
      ) : (
        <View className="flex-row items-center">
          <Pressable onPress={() => setEditing(true)} hitSlop={8} className="px-2">
            <Text className="text-[16px] text-accent">Edit</Text>
          </Pressable>
          <SettingsButton />
        </View>
      ),
    });
  }, [editing, navigation, data, isPending]);

  const copyPath = () => {
    const text = data?.path ?? '';
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => execCommandCopy(text));
    } else if (typeof document !== 'undefined') {
      execCommandCopy(text);
    }
  };

  if (isLoading) return <ActivityIndicator className="flex-1" />;
  if (isError || !data) return (
    <View className="flex-1 items-center justify-center">
      <Text className="text-[15px] text-text-secondary">Item not found.</Text>
    </View>
  );

  return (
    <>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 12 }} keyboardShouldPersistTaps="handled">

          <View className="items-center gap-1.5 mb-2">
            <CoverArt id={data.id} size={180} width={data.type === 'video' ? 120 : undefined} className="mb-1" cacheBust={coverArtRevision || undefined} />
            {editing && (
              <View className="flex-row gap-2 mb-1">
                <Pressable
                  className={`px-3 py-1.5 rounded-md bg-background-elevated${coverArtPending ? ' opacity-50' : ''}`}
                  onPress={pickCoverArt}
                  disabled={coverArtPending}
                >
                  <Text className="text-[13px] font-medium text-accent">Change</Text>
                </Pressable>
                <Pressable
                  className={`px-3 py-1.5 rounded-md bg-background-elevated${coverArtPending ? ' opacity-50' : ''}`}
                  onPress={revertCoverArt}
                  disabled={coverArtPending}
                >
                  <Text className="text-[13px] font-medium text-accent">Revert to embedded</Text>
                </Pressable>
              </View>
            )}
            <Text className="text-2xl font-bold text-center text-text">{displayTitle(data)}</Text>
            {data.type === 'audio' && data.artist ? <Text className="text-base text-center text-text-secondary">{data.artist}</Text> : null}
            {data.type === 'audio' && data.album ? <Text className="text-base text-center text-text-secondary">{data.album}</Text> : null}
            {data.group_id != null && groupQuery.data && (
              <Pressable
                className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-elevated mt-1"
                onPress={() => router.push(`/(tabs)/library/group/${data.group_id}`)}
                hitSlop={8}
              >
                <FontAwesome name="folder-open" size={12} color={colors.iconSecondary} />
                <Text className="text-[13px] text-text-secondary">{groupQuery.data.name}</Text>
                <FontAwesome name="angle-right" size={12} color={colors.iconSecondary} />
              </Pressable>
            )}
          </View>

          {data.type === 'audio' && (
            <View className="gap-2.5 mb-2">
              <Pressable
                className="py-3.5 rounded-[10px] items-center bg-accent"
                onPress={() => startPlayback(() => {
                  setQueue([data]);
                  useUiStore.getState().openNowPlaying();
                }, data.id)}
              >
                <Text className="text-white text-base font-semibold">Play</Text>
              </Pressable>
              <Pressable className="py-3.5 rounded-[10px] items-center bg-background-elevated" onPress={() => setSheetOpen(true)}>
                <Text className="text-base font-semibold text-text">Add to Playlist</Text>
              </Pressable>
            </View>
          )}

          {data.type === 'video' && (
            <VideoPlaybackSection data={data} onAddToPlaylist={() => setSheetOpen(true)} onImportFromTmdb={() => setTmdbOpen(true)} />
          )}

          <SectionHeader title="General" />
          <MetaField label="Title"  value={title}  editing={editing} onChangeText={setTitle} />
          {data.type === 'audio' && (
            <>
              <MetaField label="Artist" value={artist} editing={editing} onChangeText={setArtist} />
              <MetaField label="Album"  value={album}  editing={editing} onChangeText={setAlbum} />
            </>
          )}
          <MetaField label="Year"   value={year}   editing={editing} onChangeText={setYear}  keyboardType="numeric" />
          <Pressable
            className="flex-row items-center justify-between py-2"
            onPress={() => { if (editing) setShowYear((v) => !v); }}
          >
            <Text className="text-[14px] text-text-secondary">Show Year in Title</Text>
            <View className={`w-5 h-5 rounded border items-center justify-center ${showYear ? 'bg-accent border-accent' : 'border-text-secondary'}`}>
              {showYear && <FontAwesome name="check" size={12} color="#fff" />}
            </View>
          </Pressable>
          {data.last_played_at && (
            <MetaField
              label="Last Played"
              value={new Date(data.last_played_at.replace(' ', 'T') + 'Z').toLocaleString()}
              editing={false}
            />
          )}
          {data.play_count > 0 && (
            <MetaField
              label="Play Count"
              value={String(data.play_count)}
              editing={false}
            />
          )}

          <SectionHeader title="Tags" />
          {!editing && tags.length === 0 ? (
            <Text className="text-[14px] italic py-1 text-text-dim">No tags. Tap Edit to add them.</Text>
          ) : (
            <TagInput
              tags={tags}
              onChange={setTags}
              suggestions={allTagsQuery.data ?? []}
              editing={editing}
            />
          )}

          {data.type === 'audio' && (
            <>
              <SectionHeader title="Audio" />
              <MetaField label="Genre"        value={genre}       editing={editing} onChangeText={setGenre} />
              <MetaField label="Track Number" value={trackNumber} editing={editing} onChangeText={setTrackNumber} keyboardType="numeric" />
              <MetaField label="Disc Number"  value={discNumber}  editing={editing} onChangeText={setDiscNumber}  keyboardType="numeric" />
              <MetaField label="Album Artist" value={albumArtist} editing={editing} onChangeText={setAlbumArtist} />
              <SectionHeader title="Timed Lyrics" />
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-[14px] text-text-secondary">
                  {timedLyricsQuery.data?.lines?.length
                    ? `${timedLyricsQuery.data.lines.length} timed lines`
                    : 'No timed lyrics'}
                </Text>
                <View className="flex-row gap-2">
                  <Pressable
                    className={`px-2.5 py-1.5 rounded-md min-w-[40px] items-center bg-background-elevated${importTimedLyrics.isPending ? ' opacity-50' : ''}`}
                    onPress={() => importTimedLyrics.mutate()}
                    disabled={importTimedLyrics.isPending}
                  >
                    {importTimedLyrics.isPending
                      ? <ActivityIndicator size="small" color={accent} />
                      : <Text className="text-[13px] text-accent font-medium">Import from LRCLIB</Text>}
                  </Pressable>
                  {!!timedLyricsQuery.data?.lines?.length && (
                    <>
                      <Pressable
                        className="px-2.5 py-1.5 rounded-md min-w-[40px] items-center bg-background-elevated"
                        onPress={() => setTimingEditorOpen(true)}
                      >
                        <Text className="text-[13px] text-accent font-medium">Edit</Text>
                      </Pressable>
                      <Pressable
                        className={`px-2.5 py-1.5 rounded-md min-w-[40px] items-center bg-background-elevated${clearTimedLyrics.isPending ? ' opacity-50' : ''}`}
                        onPress={() => clearTimedLyrics.mutate()}
                        disabled={clearTimedLyrics.isPending}
                      >
                        <Text className="text-[13px] text-danger font-medium">Clear</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>
              {importTimedLyrics.data && (
                <Text className={`text-[13px]${importTimedLyrics.data.found ? ' text-[#30d158]' : ' text-[#ff9f0a]'}`}>
                  {importTimedLyrics.data.found
                    ? `Found ${importTimedLyrics.data.lines?.length} lines`
                    : 'Not found on LRCLIB — try editing title/artist and retry'}
                </Text>
              )}
              <Text className="text-xs italic text-text-dim">
                Use the Lyrics view in Now Playing to set timestamps manually.
              </Text>

              <SectionHeader title="Credits" />
              <PeopleSection mediaId={numId} type="audio" editing={editing} />
              <SectionHeader title="Lyrics" />
              {editing ? (
                <TextInput
                  className="border border-border rounded-lg px-3 py-2.5 text-[14px] text-text bg-background-secondary min-h-[200px]"
                  style={{ textAlignVertical: 'top', lineHeight: 22 }}
                  value={lyrics}
                  onChangeText={setLyrics}
                  placeholder="Paste or type lyrics…"
                  placeholderTextColor={colors.textDim}
                  multiline
                  autoCorrect={false}
                  autoCapitalize="none"
                />
              ) : (
                lyrics ? (
                  <Text className="text-[14px] leading-[22px] py-1 text-text" selectable>{lyrics}</Text>
                ) : (
                  <Text className="text-[14px] italic py-1 text-text-dim">No lyrics saved. Tap Edit to add them.</Text>
                )
              )}
            </>
          )}

          {data.type === 'video' && (
            <>
              <SectionHeader title="Video" />
              <VideoTypePicker value={videoType} editing={editing} onChange={setVideoType} />
              <MetaField label="Series"          value={series}         editing={editing} onChangeText={setSeries} />
              <MetaField label="Season"          value={season}         editing={editing} onChangeText={setSeason}         keyboardType="numeric" />
              <MetaField label="Episode"         value={episode}        editing={editing} onChangeText={setEpisode}        keyboardType="numeric" />
              <MetaField label="Rating"          value={rating}         editing={editing} onChangeText={setRating}         placeholder="PG-13, TV-MA, …" />
              <MetaField label="Air Date"        value={airDate}        editing={editing} onChangeText={setAirDate}        placeholder="YYYY-MM-DD" />
              <MetaField label="Production Date" value={productionDate} editing={editing} onChangeText={setProductionDate} placeholder="YYYY-MM-DD" />
              <MetaField label="Resolution"      value={resolution}     editing={false}   onChangeText={setResolution}     placeholder="1920x1080" />
              <SectionHeader title="Credits" />
              <PeopleSection mediaId={numId} type="video" editing={editing} />
              <SectionHeader title="Chapters" />
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-[14px] text-text-secondary">
                  {chaptersQuery.data?.length
                    ? `${chaptersQuery.data.length} chapter${chaptersQuery.data.length !== 1 ? 's' : ''}`
                    : 'No chapters detected'}
                </Text>
                <Pressable
                  className={`px-2.5 py-1.5 rounded-md min-w-[40px] items-center bg-background-elevated${generateChapters.isPending ? ' opacity-50' : ''}`}
                  onPress={() => generateChapters.mutate()}
                  disabled={generateChapters.isPending}
                >
                  {generateChapters.isPending
                    ? <ActivityIndicator size="small" color={accent} />
                    : <Text className="text-[13px] text-accent font-medium">{chaptersQuery.data?.length ? 'Regenerate' : 'Generate'}</Text>}
                </Pressable>
              </View>
              {generateChapters.data && (
                <Text className={`text-[13px]${generateChapters.data.chapters_found > 0 ? ' text-[#30d158]' : ' text-[#ff9f0a]'}`}>
                  {generateChapters.data.chapters_found > 0
                    ? `Found ${generateChapters.data.chapters_found} chapter${generateChapters.data.chapters_found !== 1 ? 's' : ''}, ${generateChapters.data.thumbnails_generated} thumbnail${generateChapters.data.thumbnails_generated !== 1 ? 's' : ''} generated`
                    : 'No chapters found in this file'}
                </Text>
              )}
            </>
          )}

          {editing && isSaveError && (
            <Text className="text-sm text-danger">Failed to save. Please try again.</Text>
          )}

          <View className="flex-row items-center gap-2 py-2 border-t border-b border-hairline border-border mb-1">
            <Text className="flex-1 text-xs text-text-dim" selectable numberOfLines={2}>{data.path}</Text>
            <Pressable onPress={copyPath} hitSlop={8} className="p-1">
              <FontAwesome name="copy" size={14} color={colors.iconSecondary} />
            </Pressable>
          </View>

        </ScrollView>
      </KeyboardAvoidingView>

      <AddToPlaylistSheet mediaIds={[data.id]} visible={sheetOpen} onClose={() => setSheetOpen(false)} />

      {data.type === 'video' && (
        <TmdbImportSheet
          mediaId={data.id}
          filePath={data.path}
          currentTitle={data.title}
          currentSeries={data.video_metadata?.series ?? null}
          currentVideoType={data.video_metadata?.video_type ?? null}
          currentSeason={data.video_metadata?.season ?? null}
          currentEpisode={data.video_metadata?.episode ?? null}
          currentTmdbId={data.video_metadata?.tmdb_id ?? null}
          visible={tmdbOpen}
          onClose={() => setTmdbOpen(false)}
        />
      )}

      <Modal visible={timingEditorOpen} animationType="slide" onRequestClose={() => setTimingEditorOpen(false)}>
        <View className="flex-1 bg-background p-4 pb-8">
          <View className="pb-3 mb-1 border-b border-hairline border-border">
            <Text className="text-[17px] font-semibold text-text">Edit Timed Lyrics</Text>
            {saveTimedLyrics.isError && (
              <Text className="text-[13px] text-danger mt-1">Failed to save. Try again.</Text>
            )}
          </View>
          <TimingEditor
            initialLines={(timedLyricsQuery.data?.lines ?? []).map((l) => ({ text: l.text, start_ms: l.start_ms }))}
            positionMs={position}
            onSave={(lines) => saveTimedLyrics.mutate(lines)}
            onCancel={() => setTimingEditorOpen(false)}
          />
        </View>
      </Modal>
    </>
  );
}
