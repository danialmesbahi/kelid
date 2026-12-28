import type { DealType, Listing, ListingFolder } from './model';
import { toEnDigits, toFaDigits } from './persian';
import { filterListings } from './store';

export const filesPerPage = 20;
export const unfiled = 'unfiled';
export const maxFolderSize = 5000;
export const maxFolderName = 60;

export function isFolderColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function listingsInFolder(all: Listing[], folders: ListingFolder[], id: string) {
  if (id === unfiled) {
    const filed = new Set(folders.flatMap((folder) => folder.listingIds));
    return all.filter((file) => !filed.has(file.id));
  }
  const folder = folders.find((f) => f.id === id);
  if (!folder) return id ? [] : all;
  const ids = new Set(folder.listingIds);
  return all.filter((file) => ids.has(file.id));
}

// Build the picker from current access, but retain all existing members, even
// if they aren't visible on this device. A selection can span pages and searches.
export function folderAddOptions(listings: Listing[], folder: ListingFolder) {
  const members = new Set(folder.listingIds);
  const available = listings.filter(l => !members.has(l.id));
  return {
    available,
    withSelection(selected: ReadonlySet<string>): ListingFolder {
      const added = available.filter(l => selected.has(l.id)).map(l => l.id);
      return { ...folder, listingIds: [...folder.listingIds, ...added] };
    },
  };
}

export function listingFolderOptions(listings: Listing[], folders: ListingFolder[]) {
  const ids = new Set(listings.map((l) => l.id));
  return {
    unassigned: { id: unfiled, name: 'بدون پوشه', count: listingsInFolder(listings, folders, unfiled).length },
    entries: folders.map((folder) => ({ folder, count: folder.listingIds.filter((id) => ids.has(id)).length })),
  };
}

// Prefer folders with recently updated, visible listings. Empty folders are still reachable.
export function dashboardFolders(listings: Listing[], folders: ListingFolder[], limit: number) {
  const updated = new Map(listings.map(file => [file.id, file.updatedAt]));
  return folders.map(folder => {
    let count = 0;
    let latest = '';
    for (const id of folder.listingIds) {
      const date = updated.get(id);
      if (date === undefined) continue;
      count++;
      if (date > latest) latest = date;
    }
    return { folder, count, latest };
  }).sort((a, b) => b.latest.localeCompare(a.latest)).slice(0, limit);
}

export function folderPageFromText(text: string, pages: number): number | undefined {
  const digits = toEnDigits(text.trim());
  if (!/^\d+$/.test(digits)) return undefined;
  const page = Number(digits);
  return page >= 1 && page <= pages ? page : undefined;
}

export function folderFilePage<T>(matches: readonly T[], requested: number) {
  const pages = Math.max(1, Math.ceil(matches.length / filesPerPage));
  const page = Math.max(1, Math.min(requested, pages));
  return { page, pages, visible: matches.slice((page - 1) * filesPerPage, page * filesPerPage) };
}

export type FolderFilter = { query: string; deal: DealType | 'all'; scope: 'public' | 'private'; page: number };
export const initialFolderFilter: FolderFilter = { query: '', deal: 'all', scope: 'public', page: 1 };

export function filterFolder(members: Listing[], filter: FolderFilter) {
  const privateCount = members.filter(l => l.private).length;
  const publicCount = members.length - privateCount;
  const scope: FolderFilter['scope'] = privateCount && (!publicCount || filter.scope === 'private') ? 'private' : 'public';
  const scoped = members.filter(l => !!l.private === (scope === 'private'));
  const deals = (['sale', 'rent', 'full'] as const).filter(d => scoped.some(l => l.deal === d));
  const found = filterListings(scoped, { deal: filter.deal === 'all' ? undefined : filter.deal, query: filter.query.trim() });
  const { page, visible } = folderFilePage(found, filter.page);
  return { privateCount, publicCount, scope, deals, count: found.length, page, visible };
}

export function fileRangeLabel(page: number, count: number) {
  const start = (page - 1) * filesPerPage + 1;
  const end = Math.min(count, page * filesPerPage);
  if (start === end) return `فایل ${toFaDigits(start)} از ${toFaDigits(count)}`;
  return `${toFaDigits(start)} تا ${toFaDigits(end)} از ${toFaDigits(count)} فایل`;
}

export function folderPageItems(page: number, pages: number): (number | null)[] {
  if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 3) return [1, 2, 3, null, pages];
  if (page >= pages - 2) return [1, null, pages - 2, pages - 1, pages];
  return [1, null, page, null, pages];
}

export function filePageItems(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, null, pages];
  if (page >= pages - 3) return [1, null, pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, null, page - 1, page, page + 1, null, pages];
}
