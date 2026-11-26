import { describe, expect, it } from 'vitest';
import { TRIALS, applyTry, readOn, setAll, setTrial, type KV, type Trial } from '../src/client/shisaku';

const mem = (init?: string): KV & { v: string | null } => {
  const m = { v: init ?? null, get: () => m.v, set: (_k: string, v: string) => void (m.v = v) };
  return m;
};
const LIST: Trial[] = [
  { id: 'a', kind: 'switch', name: 'A', what: '', since: '1/1' },
  { id: 'b', kind: 'switch', name: 'B', what: '', since: '1/1' },
  { id: 's', kind: 'screen', name: 'S', what: '', since: '1/1', href: '/lab' },
];

describe('試作の棚', () => {
  it('一覧：名前はかぶらず、形が決まりどおり。画面は行き先を1つ持つ', () => {
    const ids = TRIALS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TRIALS) {
      expect(t.id).toMatch(/^[a-z0-9][a-z0-9-]{0,39}$/);
      expect(t.name && t.what && t.since).toBeTruthy();
      if (t.kind === 'screen') expect(!!t.href !== !!t.load).toBe(true);
      else expect(t.href ?? t.load).toBeUndefined();
    }
  });

  it('最初は全部「切」。入れる・切るはスマホが覚える', () => {
    const s = mem();
    expect(readOn(s, LIST)).toEqual([]);
    expect(setTrial('a', true, s, LIST)).toEqual(['a']);
    expect(setTrial('a', true, s, LIST)).toEqual(['a']);
    expect(setTrial('b', true, s, LIST)).toEqual(['a', 'b']);
    expect(setTrial('a', false, s, LIST)).toEqual(['b']);
    expect(readOn(s, LIST)).toEqual(['b']);
  });

  it('まとめて：全部入れる・全部切る（画面は数えない）', () => {
    const s = mem();
    expect(setAll(true, s, LIST)).toEqual(['a', 'b']);
    expect(setAll(false, s, LIST)).toEqual([]);
  });

  it('一覧から外れた試作・画面の名前・壊れた覚え書きは捨てる', () => {
    expect(readOn(mem('["a","gone","s","a",3]'), LIST)).toEqual(['a']);
    expect(readOn(mem('{broken'), LIST)).toEqual([]);
    expect(readOn(mem('"a"'), LIST)).toEqual([]);
    expect(setTrial('gone', true, mem(), LIST)).toEqual([]);
  });

  it('?try=：入れる・「-」で切る・off で全部切る。知らない名前は捨てる', () => {
    expect(applyTry('a', [], LIST)).toEqual(['a']);
    expect(applyTry('a,b', [], LIST)).toEqual(['a', 'b']);
    expect(applyTry('-a', ['a', 'b'], LIST)).toEqual(['b']);
    expect(applyTry('off,b', ['a'], LIST)).toEqual(['b']);
    expect(applyTry('A, nope,<x>,s', [], LIST)).toEqual(['a']);
    expect(applyTry('', ['a'], LIST)).toEqual(['a']);
  });
});

describe('名前 UraDev は棚への合言葉', () => {
  it('大文字小文字・全角・空白のちがいは同じ。ほかの名前は合わない', async () => {
    const { isDevName } = await import('../src/client/shisaku');
    for (const n of ['UraDev', 'uradev', ' URADEV ', 'Ura Dev', 'ＵｒａＤｅｖ']) expect(isDevName(n)).toBe(true);
    for (const n of ['UraDev2', 'Ura', 'ゆう', '']) expect(isDevName(n)).toBe(false);
  });
});
