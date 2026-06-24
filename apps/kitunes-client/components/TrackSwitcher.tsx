// Native stub — track switching is only available for HLS sessions on web.
export function TrackSwitcher(_props: {
  audioTracks: unknown[];
  subtitleTracks: unknown[];
  imageSubs?: unknown[];
  activeAudioIndex: number | null;
  activeSubtitleIndex: number | null;
  activeBurnSubtitleIndex?: number | null;
  onSwitchAudio: (streamIndex: number) => void;
  onSwitchSubtitle: (streamIndex: number | null) => void;
  onSwitchBurnSubtitle?: (streamIndex: number | null) => void;
  switchingAudio: boolean;
  switchingBurnSubtitle?: boolean;
}): null {
  return null;
}
