import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { playVoiceStartCue, playVoiceStopCue, VOICE_CUE_MS } from '../voice-cues';

const seekTo = vi.fn(() => Promise.resolve());
const play = vi.fn();
const createAudioPlayer = vi.fn((_asset?: unknown) => ({ seekTo, play }));

vi.mock('expo-audio', () => ({ createAudioPlayer: (a: unknown) => createAudioPlayer(a) }));
// Metro resolves require() of bundled assets; plain node has none.
vi.mock('../voice-cue-assets', () => ({ VOICE_CUE_ASSETS: { start: 1, stop: 2 } }));

const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('voice cues', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    seekTo.mockClear();
    play.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('start cue plays and resolves only after the cue length', async () => {
    let done = false;
    const p = playVoiceStartCue().then(() => {
      done = true;
    });
    await tick();
    expect(play).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(VOICE_CUE_MS - 1);
    await tick();
    expect(done).toBe(false);
    vi.advanceTimersByTime(1);
    await p;
    expect(done).toBe(true);
  });

  it('rewinds before every play and reuses one player per cue', async () => {
    playVoiceStopCue();
    await tick();
    playVoiceStopCue();
    await tick();
    expect(seekTo).toHaveBeenCalledWith(0);
    expect(play).toHaveBeenCalledTimes(2);
    expect(createAudioPlayer.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('keeps the recording flow alive when the player throws', async () => {
    seekTo.mockRejectedValueOnce(new Error('boom'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const p = playVoiceStartCue();
    await tick();
    vi.advanceTimersByTime(VOICE_CUE_MS);
    await expect(p).resolves.toBeUndefined();
    warn.mockRestore();
  });
});
