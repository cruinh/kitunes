export type PlayerStatus = {
  currentTime: number;
  duration: number;
  playing: boolean;
  didJustFinish: boolean;
  isLoaded: boolean;
  isBuffering: boolean;
  /** true when a non-recoverable playback error occurred. */
  error: boolean;
};
