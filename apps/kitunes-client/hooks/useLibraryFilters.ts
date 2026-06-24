import { type SortCol, type SortDir } from '@/components/LibraryColumnHeader';
import { useDebounce } from '@/hooks/useDebounce';
import { sortMediaItems } from '@/lib/sortMediaItems';
import type { MediaItem } from '@/lib/types';
import type { TagFilter } from '@/lib/api';
import { useCallback, useEffect, useState } from 'react';

export type TypeFilter = 'all' | 'audio' | 'video' | 'video-tv' | 'groups' | 'flatten';

export function useLibraryFilters() {
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [tagFilter, setTagFilter] = useState<TagFilter>({ include: [], exclude: [] });
  const [tagFilterOpen, setTagFilterOpen] = useState(false);
  const [sortCol, setSortCol] = useState<SortCol | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebounce(searchQuery, 300);

  useEffect(() => {
    setSortCol(null);
    setSortDir('asc');
  }, [typeFilter]);

  const handleSort = useCallback((col: SortCol) => {
    setSortCol((prev) => {
      if (prev === col) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        return col;
      }
      setSortDir('asc');
      return col;
    });
  }, []);

  const sortItems = useCallback(
    <T extends MediaItem>(items: T[]): T[] =>
      sortCol ? sortMediaItems(items, sortCol, sortDir) : items,
    [sortCol, sortDir],
  );

  const applyTypeFilter = useCallback(
    <T extends MediaItem>(items: T[]): T[] => {
      if (typeFilter === 'all' || typeFilter === 'groups' || typeFilter === 'flatten') return items;
      if (typeFilter === 'video-tv') return items.filter((item) => item.type === 'video');
      return items.filter((item) => item.type === typeFilter);
    },
    [typeFilter],
  );

  const clearSearch = useCallback(() => setSearchQuery(''), []);

  const applyTagFilter = useCallback(
    <T extends MediaItem>(items: T[]): T[] => {
      if (tagFilter.include.length === 0 && tagFilter.exclude.length === 0) return items;
      return items.filter((item) => {
        const tags = item.tags ?? [];
        if (tagFilter.include.length > 0 && !tagFilter.include.every((t) => tags.includes(t))) return false;
        if (tagFilter.exclude.length > 0 && tagFilter.exclude.some((t) => tags.includes(t))) return false;
        return true;
      });
    },
    [tagFilter],
  );

  const hasTagFilter = tagFilter.include.length > 0 || tagFilter.exclude.length > 0;

  return {
    showFavoritesOnly,
    setShowFavoritesOnly,
    typeFilter,
    setTypeFilter,
    tagFilter,
    setTagFilter,
    tagFilterOpen,
    setTagFilterOpen,
    hasTagFilter,
    applyTagFilter,
    sortCol,
    sortDir,
    handleSort,
    sortItems,
    searchQuery,
    setSearchQuery,
    debouncedQuery,
    clearSearch,
    applyTypeFilter,
    isSearching: debouncedQuery.length > 0,
  };
}
