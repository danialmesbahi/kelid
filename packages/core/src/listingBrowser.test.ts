import { describe, expect, it } from 'vitest';
import { dashboardFolders, filterFolder, folderAddOptions, folderFilePage, folderPageItems, folderPageFromText, initialFolderFilter, listingsInFolder, unfiled } from './listingBrowser';
import type { Listing } from './model';
import { seedListings } from './seed';

const files: Listing[] = [
  { ...seedListings[0]!, id: 'a', area: 125, deal: 'sale', neighborhood: 'ونک', private: false, updatedAt: '2026-01-02T00:00:00Z' },
  { ...seedListings[0]!, id: 'b', area: 78, deal: 'rent', private: true, updatedAt: '2026-01-03T00:00:00Z' },
  { ...seedListings[0]!, id: 'c', area: 80, deal: 'full', private: false, updatedAt: '2026-01-01T00:00:00Z' },
];
const folders = [
  { id: 'first', name: 'ونک', listingIds: ['a', 'missing'] },
  { id: 'second', name: 'بازدید', listingIds: ['a', 'b'] },
  { id: 'empty', name: 'خالی', listingIds: [] },
];

describe('personal folder navigation', () => {
  it('keeps the first, current and last page in the compact picker with at most five slots', () => {
    expect(folderPageItems(2, 3)).toEqual([1, 2, 3]);
    expect(folderPageItems(1, 15)).toEqual([1, 2, 3, null, 15]);
    expect(folderPageItems(8, 15)).toEqual([1, null, 8, null, 15]);
    expect(folderPageItems(15, 15)).toEqual([1, null, 13, 14, 15]);
    for (let page = 1; page <= 251; page++) {
      const items = folderPageItems(page, 251);
      expect(items).toContain(page);
      expect(items).toHaveLength(5);
    }
  });
  it('accepts valid page numbers in Persian, Arabic and Latin digits only', () => {
    for (const text of [' ۲۵۰ ', '٢٥٠', '250']) expect(folderPageFromText(text, 250)).toBe(250);
    for (const text of ['', '۰', '۲۵۱', '-1', '۲.۱', '3e1', '1x']) expect(folderPageFromText(text, 250)).toBeUndefined();
  });
  it('limits the picker to one page, even for thousands of files or a shorter search result', () => {
    const ids = Array.from({ length: 5001 }, (_, i) => i + 1);
    const result = folderFilePage(ids, 225);
    expect(result.pages).toBe(251);
    expect(result.visible).toHaveLength(20);
    expect(result.visible[0]).toBe(4481);
    expect(folderFilePage(ids, 251).visible).toEqual([5001]);
    expect(folderFilePage(ids.slice(0, 21), 251)).toEqual({ page: 2, pages: 2, visible: [21] });
    expect(folderFilePage([], 2)).toEqual({ page: 1, pages: 1, visible: [] });
  });
  it('shows shortcuts in order of most recent visible updates and excludes missing listings from counts', () => {
    const items = dashboardFolders(files, folders, 2);
    expect(items.map(x => [x.folder.id, x.count])).toEqual([['second', 2], ['first', 1]]);
    expect(folders.map(f => f.id)).toEqual(['first', 'second', 'empty']);
  });
  it('only adds accessible new files and preserves members outside the current view', () => {
    const target = { ...folders[0]!, color: '#55aa22' };
    const picker = folderAddOptions(files, target);
    expect(picker.available).toEqual([files[1], files[2]]);
    expect(picker.withSelection(new Set(['a', 'b', 'stale']))).toEqual({
      ...target, listingIds: ['a', 'missing', 'b'],
    });
    expect(picker.withSelection(new Set())).toEqual(target);
  });
  it('never expands an unknown or empty folder to every listing', () => {
    expect(listingsInFolder(files, folders, 'missing')).toEqual([]);
    expect(listingsInFolder(files, folders, 'empty')).toEqual([]);
    expect(listingsInFolder(files, folders, unfiled)).toEqual([files[2]]);
  });
  it('keeps public and private scopes separate and opens a private-only folder with its files visible', () => {
    const members = listingsInFolder(files, folders, 'second');
    expect(filterFolder(members, initialFolderFilter).visible).toEqual([files[0]]);
    expect(filterFolder(members, { ...initialFolderFilter, scope: 'private' }).visible).toEqual([files[1]]);
    expect(filterFolder([files[1]!], initialFolderFilter).visible).toEqual([files[1]]);
  });
  it('matches Persian input inside the folder and bounds pagination after edits', () => {
    expect(filterFolder(files, { ...initialFolderFilter, query: '۱۲۵ متری', page: 3 })).toMatchObject({
      page: 1, count: 1, visible: [files[0]],
    });
    expect(filterFolder(files, { ...initialFolderFilter, deal: 'full' }).visible).toEqual([files[2]]);
  });
});
