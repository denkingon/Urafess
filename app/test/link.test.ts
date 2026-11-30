import { describe, expect, it } from 'vitest';
import { GROUPS, groupsFor, isLinkName, isUraLinkName, linkDoor, resolveUrl, shortUrl } from '../src/client/link';
import { isHQName } from '../src/shared/hostkey';
import { isDevName, isTestName } from '../src/client/shisaku';

describe('りんく／うらりんく：一覧', () => {
  it('名前はかぶらず、形が決まりどおり。リンクは https:// か、アプリの中（/）', () => {
    const groupIds = GROUPS.map((g) => g.id);
    expect(new Set(groupIds).size).toBe(groupIds.length);
    const items = GROUPS.flatMap((g) => g.items);
    const ids = items.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of GROUPS) {
      expect(g.name && g.en).toBeTruthy();
      expect(g.items.length).toBeGreaterThan(0);
    }
    for (const x of items) {
      expect(x.id).toMatch(/^[a-z0-9][a-z0-9-]{0,39}$/);
      expect(x.name && x.en).toBeTruthy();
      expect(x.url).toMatch(/^(https:\/\/[^\s]+|\/[^\s]*)$/);
    }
  });

  it('りんくは配る用だけ（管理系を入れない）。うらりんくは全部で、配る用が先頭', () => {
    const link = groupsFor(false);
    expect(link.length).toBeGreaterThan(0);
    expect(link.every((g) => !g.ura)).toBe(true);
    const ura = groupsFor(true);
    expect(ura).toEqual([...GROUPS]);
    expect(ura[0].ura).toBe(false);
    expect(ura.some((g) => g.ura)).toBe(true);
    // 運営のリンク（GitHub・Notion・claude.ai）が、りんくに1本も混ざっていない
    const shared = link.flatMap((g) => g.items.map((x) => x.url)).join(' ');
    expect(shared).not.toMatch(/github\.com|notion\.com|claude\.ai/);
  });

  it('「/」で始まるリンクは、いま開いているアプリの場所につなぐ', () => {
    expect(resolveUrl('/', 'https://urafess.denkingon.workers.dev')).toBe('https://urafess.denkingon.workers.dev/');
    expect(resolveUrl('/?g=x', 'http://localhost:8787/')).toBe('http://localhost:8787/?g=x');
    expect(resolveUrl('https://github.com/denkingon/Urafess', 'https://a.example')).toBe('https://github.com/denkingon/Urafess');
    expect(shortUrl('https://urafess.denkingon.workers.dev/')).toBe('urafess.denkingon.workers.dev');
    expect(shortUrl('https://github.com/denkingon/Urafess')).toBe('github.com/denkingon/Urafess');
  });
});

describe('名前「りんく」「うらりんく」はページへの合言葉', () => {
  it('ひらがな・カタカナ・英字、全角半角・大文字小文字・空白のちがいは同じ', () => {
    for (const n of ['りんく', 'リンク', 'ﾘﾝｸ', 'link', 'Link', 'ＬＩＮＫ', ' り ん く ']) {
      expect(isLinkName(n)).toBe(true);
      expect(linkDoor(n)).toBe('/link');
    }
    for (const n of ['うらりんく', 'ウラリンク', 'うらリンク', 'uralink', 'UraLink', 'Ura Link', 'ｕｒａｌｉｎｋ']) {
      expect(isUraLinkName(n)).toBe(true);
      expect(linkDoor(n)).toBe('/uralink');
    }
  });

  it('ほかの名前は合わない（りんくを含むだけの名前も、ふつうの参加者）', () => {
    for (const n of ['', 'りん', 'りんくん', 'りんく2', 'リンクス', 'links', 'うら', 'うらりんくん', 'ゆう', 'HQ', 'UraDev']) {
      expect(linkDoor(n)).toBeNull();
    }
  });

  it('ほかの合言葉（HQ・UraDev・テスト）とぶつからない', () => {
    for (const n of ['りんく', 'リンク', 'link', 'うらりんく', 'ウラリンク', 'uralink']) {
      expect(isHQName(n)).toBe(false);
      expect(isDevName(n)).toBe(false);
      expect(isTestName(n)).toBe(false);
    }
  });
});
