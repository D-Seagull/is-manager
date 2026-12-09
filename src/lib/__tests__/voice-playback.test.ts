import { afterEach, describe, expect, it, vi } from 'vitest';

import { rewindAfterFinish } from '../voice-playback';

// Android (expo-audio 58): after didJustFinish the player stays in "play",
// so a bare seekTo(0) started the voice message over — it looped.
describe('rewindAfterFinish', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('pauses BEFORE seeking back to 0', () => {
    const calls: string[] = [];
    const player = {
      pause: vi.fn(() => {
        calls.push('pause');
      }),
      seekTo: vi.fn((s: number) => {
        calls.push(`seekTo(${s})`);
        return Promise.resolve();
      }),
    };
    rewindAfterFinish(player);
    expect(calls).toEqual(['pause', 'seekTo(0)']);
    expect(player.pause).toHaveBeenCalledTimes(1);
    expect(player.seekTo).toHaveBeenCalledTimes(1);
  });

  it('never calls play()', () => {
    const play = vi.fn();
    rewindAfterFinish({ pause: () => undefined, seekTo: () => Promise.resolve(), play } as never);
    expect(play).not.toHaveBeenCalled();
  });
});
