import { describe, expect, it } from 'vitest';

/**
 * 変わったこと（src/client/kawatta/*.json）の形を確かめる。PR を出すたびに1つ足すので、書き間違いをここで止める。
 * 書き方は README の「変わったことの書き方」
 */
const json = import.meta.glob<any>('../src/client/kawatta/*.json', { eager: true, import: 'default' });
const imgs = new Set(Object.keys(import.meta.glob('../src/client/public/kawatta/*', { query: '?url', import: 'default' })).map((p) => p.replace('../src/client/public', '')));
const files = Object.keys(json).map((p) => p.replace(/^.*\//, ''));
const WHO = ['UraDev', '本部', '参加者'];

describe('変わったこと', () => {
  it('1つ以上ある', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const f of files) {
    describe(f, () => {
      const k = json[`../src/client/kawatta/${f}`];

      it('ファイル名は「日付-時分-短い名前.json」', () => {
        expect(f).toMatch(/^\d{4}-\d{2}-\d{2}-\d{4}-[a-z0-9-]+\.json$/);
      });

      it('日時・見出し・中身がある', () => {
        expect(k.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\+09:00$/);
        expect(Number.isNaN(Date.parse(k.at))).toBe(false);
        expect(typeof k.title).toBe('string');
        expect(k.title.length).toBeGreaterThan(0);
        expect(k.title.length).toBeLessThanOrEqual(40);
        expect(Array.isArray(k.items) && k.items.length).toBeTruthy();
        if (k.pr !== undefined) expect(Number.isInteger(k.pr)).toBe(true);
        expect(Object.keys(k).every((x: string) => ['at', 'pr', 'title', 'items'].includes(x))).toBe(true);
      });

      it('1つずつ：何が・どこで・誰の画面', () => {
        for (const i of k.items) {
          expect(Object.keys(i).every((x: string) => ['what', 'where', 'who', 'go', 'spot', 'img'].includes(x))).toBe(true);
          expect(typeof i.what).toBe('string');
          expect(i.what.length).toBeGreaterThan(0);
          expect(Array.isArray(i.where) && i.where.length).toBeTruthy();
          for (const w of i.where) expect(typeof w === 'string' && w.length > 0).toBe(true);
          expect(WHO).toContain(i.who);
          if (i.go !== undefined) expect(i.go).toMatch(/^\//);
          if (i.img !== undefined) {
            expect(i.img).toMatch(/^\/kawatta\/[a-z0-9-]+\.(jpg|png|webp)$/);
            expect(imgs.has(i.img)).toBe(true);
          }
          if (i.spot !== undefined) expect(typeof i.spot === 'string' && i.spot.length > 0).toBe(true);
        }
      });
    });
  }
});
