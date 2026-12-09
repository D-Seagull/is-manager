import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  playVoiceStartCue,
  playVoiceStopCue,
  VOICE_CUE_MAX_MS,
  VOICE_CUE_TAIL_MS,
} from '../voice-cues';

type Status = { didJustFinish: boolean };
let onStatus: ((s: Status) => void) | null = null;
const remove = vi.fn();
const seekTo = vi.fn((_seconds: number) => Promise.resolve());
const play = vi.fn();
const pause = vi.fn();
const addListener = vi.fn((_event: string, cb: (s: Status) => void) => {
  onStatus = cb;
  return { remove };
});
const createAudioPlayer = vi.fn((_asset?: unknown) => ({ seekTo, play, pause, addListener }));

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
    pause.mockClear();
    remove.mockClear();
    onStatus = null;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('start cue waits for the player to report the end, then a short tail', async () => {
    let done = false;
    const p = playVoiceStartCue().then(() => {
      done = true;
    });
    await tick();
    expect(play).toHaveBeenCalledTimes(1);
    // A slow iOS start: well past the file's own length, still playing.
    vi.advanceTimersByTime(500);
    await tick();
    expect(done).toBe(false);
    onStatus?.({ didJustFinish: true });
    vi.advanceTimersByTime(VOICE_CUE_TAIL_MS - 1);
    await tick();
    expect(done).toBe(false);
    vi.advanceTimersByTime(1);
    await p;
    expect(done).toBe(true);
    expect(remove).toHaveBeenCalled();
  });

  it('start cue gives up after the safety timeout when no end is reported', async () => {
    let done = false;
    const p = playVoiceStartCue().then(() => {
      done = true;
    });
    await tick();
    vi.advanceTimersByTime(VOICE_CUE_MAX_MS - 1);
    await tick();
    expect(done).toBe(false);
    vi.advanceTimersByTime(1 + VOICE_CUE_TAIL_MS);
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

  // Android: a finished player stays in "play"; rewinding it without a
  // pause raced play() and the stop cue was sometimes not heard.
  it('pauses before rewinding, then plays — both cues', async () => {
    const order = () =>
      [pause, seekTo, play].map((f) => f.mock.invocationCallOrder[0]);
    playVoiceStopCue();
    await tick();
    const [p1, s1, pl1] = order();
    expect(p1).toBeLessThan(s1);
    expect(s1).toBeLessThan(pl1);
    pause.mockClear();
    seekTo.mockClear();
    play.mockClear();
    void playVoiceStartCue();
    await tick();
    const [p2, s2, pl2] = order();
    expect(p2).toBeLessThan(s2);
    expect(s2).toBeLessThan(pl2);
  });

  it('keeps the recording flow alive when the player throws', async () => {
    seekTo.mockRejectedValueOnce(new Error('boom'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const p = playVoiceStartCue();
    await tick();
    vi.advanceTimersByTime(VOICE_CUE_TAIL_MS);
    await expect(p).resolves.toBeUndefined();
    warn.mockRestore();
  });
});
