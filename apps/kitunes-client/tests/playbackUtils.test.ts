jest.mock('../store/playbackStore', () => ({ usePlaybackStore: { getState: jest.fn() } }));
jest.mock('../store/uiStore', () => ({ useUiStore: { getState: jest.fn() } }));
jest.mock('../lib/alert', () => ({ showConfirm: jest.fn() }));

import { sliderToVolume, volumeToSlider } from '../lib/playbackUtils';

describe('sliderToVolume', () => {
  it('maps 0 to 0', () => {
    expect(sliderToVolume(0)).toBe(0);
  });

  it('maps 1 to 1', () => {
    expect(sliderToVolume(1)).toBe(1);
  });

  it('applies a cubic curve so mid-position produces a lower volume', () => {
    expect(sliderToVolume(0.5)).toBeCloseTo(0.125, 5);
  });
});

describe('volumeToSlider', () => {
  it('maps 0 to 0', () => {
    expect(volumeToSlider(0)).toBe(0);
  });

  it('maps 1 to 1', () => {
    expect(volumeToSlider(1)).toBe(1);
  });

  it('is the inverse of sliderToVolume', () => {
    for (const p of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      expect(volumeToSlider(sliderToVolume(p))).toBeCloseTo(p, 10);
    }
  });
});
