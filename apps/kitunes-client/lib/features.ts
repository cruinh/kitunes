/**
 * Feature flags — toggle experimental or in-progress features.
 * Set a flag to `true` to enable the feature in development.
 */
export const Features = {
  /**
   * Use hls.js for web video playback instead of a bare <video> element.
   * Enables audio and subtitle track switching on web.
   * Requires the media server to expose HLS manifest/segment endpoints.
   */
  hlsVideoPlayer: false,
} as const;
