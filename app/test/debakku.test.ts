import { describe, expect, it } from 'vitest';
import { isDebakkuName } from '../src/client/shisaku';
import { buildGame, buildHata, decodeScene, encodeScene, fill, TOUR } from '../src/client/debakku/scene';
import { participantView } from '../src/shared/viewmodel';

describe('デバック', () => {
  it('名前「デバック」「デバッグ」で開く。ほかの名前では開かない', () => {
    expect(isDebakkuName('デバック')).toBe(true);
    expect(isDebakkuName(' ﾃﾞﾊﾞｯｸ ')).toBe(true);
    expect(isDebakkuName('デバッグ')).toBe(true);
    expect(isDebakkuName('デバック太郎')).toBe(false);
    expect(isDebakkuName('UraDev')).toBe(false);
  });

  it('場面は URL に載せて戻せる', () => {
    for (const st of TOUR) {
      const s = fill(st.scene);
      expect(decodeScene(encodeScene(s))).toEqual(s);
    }
  });

  it('一通りのどの場面も、本物の画面の中身が作れる', () => {
    const now = 1_800_000_000_000;
    for (const st of TOUR) {
      const s = fill(st.scene);
      const { game, me } = buildGame(s, now, now);
      expect(() => participantView(game, me, now, true, true), st.name).not.toThrow();
      expect(buildHata(s, 'じぶん', 0).t).toBe('s');
    }
  });

  it('段階を選ぶと、その段階の画面になる', () => {
    const now = 1_800_000_000_000;
    const v = (p: Parameters<typeof fill>[0]) => {
      const { game, me } = buildGame(fill(p), now, now);
      return participantView(game, me, now, true, true);
    };
    expect(v({ stage: 'lobby' }).step).toBe(0);
    expect(v({ stage: 'assigned' }).step).toBe(1);
    expect(v({ stage: 'game' }).step).toBe(4);
    expect(v({ stage: 'game', jail: 'jail' }).caught).toBe(true);
    expect(v({ stage: 'result', winner: 'oni' }).outcome).toBe('lose');
    expect(v({ stage: 'ended' }).ended).toBe(true);
  });
});
