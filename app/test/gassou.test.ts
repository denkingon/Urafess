import { describe, expect, it } from 'vitest';
import { MotionReader, type MotionSample } from '../src/client/gassou/motion';
import { FREE, SONGS, freeSlot, parseScore, roleOf, slotNote, songById, stepAt } from '../src/shared/gassou';

const still: MotionSample = { ax: 0, ay: 0, az: 0, gx: 0, gy: 0, gz: 9.8, ra: 0, rb: 0, rg: 0 };

describe('合奏：音の席', () => {
  it('はじめの3人でドミソがそろい、7人で7音、8人目から高いオクターブ', () => {
    expect([0, 1, 2].map((i) => slotNote(i).pc)).toEqual([0, 4, 7]);
    expect(new Set([0, 1, 2, 3, 4, 5, 6].map((i) => slotNote(i).pc)).size).toBe(7);
    expect(slotNote(0).midi).toBe(60);
    expect(slotNote(7).midi).toBe(72);
    expect(slotNote(14).midi).toBe(48);
  });
  it('空いている席のいちばん若い番号', () => {
    expect(freeSlot([])).toBe(0);
    expect(freeSlot([0, 1, 3])).toBe(2);
  });
});

describe('合奏：曲', () => {
  it('どの曲も読めて、和音は ド〜シ の音だけ', () => {
    for (const s of SONGS) {
      expect(s.steps.length).toBeGreaterThan(0);
      for (const st of s.steps) for (const pc of st.c) expect([0, 2, 4, 5, 7, 9, 11]).toContain(pc);
    }
    expect(songById('kirakira').steps).toHaveLength(48);
    expect(songById('yorokobi').steps).toHaveLength(32);
    expect(songById('canon').steps).toHaveLength(16);
    expect(songById('nai')).toBe(FREE);
    // ハーフタイムショー：72拍/分で約2分
    const show = songById('show');
    expect(show.steps).toHaveLength(32 * 3 + 48 + 8);
    expect((show.steps.length * 60) / show.bpm).toBeGreaterThan(120);
    expect((show.steps.length * 60) / show.bpm).toBeLessThan(180);
  });
  it('「-」は前の音のまま', () => {
    const st = parseScore('C:ド -');
    expect(st.map((x) => x.m)).toEqual([0, 0]);
  });
  it('自分の音がメロディなら主役、和音なら波、どちらでもなければ待つ', () => {
    const st = parseScore('C:ミ')[0];
    expect(roleOf(st, 4)).toBe('mel');
    expect(roleOf(st, 7)).toBe('chord');
    expect(roleOf(st, 2)).toBe('rest');
  });
  it('自動のときは、始めた時刻と速さから今の歩を数える（終わりまで来たら頭へ）', () => {
    const s = songById('canon');
    const run = { at: 1000, from: 2, bpm: 60 };
    expect(stepAt(s, 0, run, 1000)).toBe(2);
    expect(stepAt(s, 0, run, 3500)).toBe(4);
    expect(stepAt(s, 0, run, 1000 + 15_000)).toBe(1);
    expect(stepAt(s, 5, null, 99999)).toBe(5);
    // ハーフタイムショーは頭へ戻らず、最後のドミソで止まる
    const show = songById('show');
    expect(stepAt(show, 0, { at: 0, from: 0, bpm: 72 }, 10 * 60_000)).toBe(show.steps.length - 1);
    expect(stepAt(s, -1, null, 0)).toBe(15);
  });
});

describe('合奏：体の動き', () => {
  it('止まっていれば鳴らない。動くとふくらみ、止まるとゆっくり引く', () => {
    const m = new MotionReader();
    let t = 0;
    for (let i = 0; i < 60; i++) m.feed(still, (t += 1 / 60));
    expect(m.level).toBe(0);
    for (let i = 0; i < 30; i++) m.feed({ ...still, ax: i % 2 ? 4 : -4 }, (t += 1 / 60));
    const peak = m.level;
    expect(peak).toBeGreaterThan(0.5);
    for (let i = 0; i < 12; i++) m.feed(still, (t += 1 / 60));
    // 0.2秒ではまだ残っている（波が引くように）
    expect(m.level).toBeGreaterThan(peak * 0.5);
    for (let i = 0; i < 240; i++) m.feed(still, (t += 1 / 60));
    expect(m.level).toBeLessThan(0.02);
  });
  it('体ごと1回転すると1回数える（スマホを立てて持っても、寝かせて持っても）', () => {
    for (const hold of ['flat', 'upright'] as const) {
      const m = new MotionReader();
      let t = 0;
      let turns = 0;
      // 1秒に180度で2.1秒 → 1回転
      for (let i = 0; i < 126; i++) {
        const s: MotionSample = hold === 'flat' ? { ...still, ra: 180 } : { ...still, gx: 0, gy: 9.8, gz: 0, rg: 180 };
        turns += Math.abs(m.feed(s, (t += 1 / 60)).turn);
      }
      expect(turns).toBe(1);
    }
  });
  it('左右に大きく揺れ返したときだけ数える', () => {
    const m = new MotionReader();
    let t = 0;
    let sways = 0;
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i < 20; i++) sways += m.feed({ ...still, ax: k % 2 ? 6 : -6 }, (t += 1 / 60)).sway > 0 ? 1 : 0;
    }
    expect(sways).toBe(5);
    let small = 0;
    for (let k = 0; k < 6; k++) for (let i = 0; i < 20; i++) small += m.feed({ ...still, ax: k % 2 ? 1 : -1 }, (t += 1 / 60)).sway > 0 ? 1 : 0;
    expect(small).toBe(0);
  });
});
