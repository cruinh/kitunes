import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useState } from 'react';
import { router } from 'expo-router';
import { Drawer } from 'react-native-drawer-layout';
import { TagFilterPanel } from '@/components/TagFilterPanel';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AddToPlaylistSheet } from '@/components/AddToPlaylistSheet';
import { BottomSheet } from '@/components/BottomSheet';
import { BulkEditSheet, selectionType } from '@/components/BulkEditSheet';
import { BulkTmdbImportSheet } from '@/components/BulkTmdbImportSheet';
import { GroupActionsSheet } from '@/components/GroupActionsSheet';
import { GroupListItem } from '@/components/GroupListItem';
import { LibraryColumnHeader } from '@/components/LibraryColumnHeader';
import { LibrarySearchBar } from '@/components/LibrarySearchBar';
import StandardButton from '@/components/StandardButton';
import { MediaActionsSheet } from '@/components/MediaActionsSheet';
import { MediaListItem } from '@/components/MediaListItem';
import { MoveToGroupSheet } from '@/components/MoveToGroupSheet';
import { SelectionFooter } from '@/components/SelectionFooter';
import type { useLibraryBrowser } from '@/hooks/useLibraryBrowser';
import type { useLibraryFilters } from '@/hooks/useLibraryFilters';
import type { LibraryGroup, MediaItem } from '@/lib/types';
import { accent, danger } from '@/lib/tokens';
import { useColors } from '@/lib/useColors';
import { useUiStore } from '@/store/uiStore';

type Browser = ReturnType<typeof useLibraryBrowser>;
type Filters = ReturnType<typeof useLibraryFilters>;

type Props = {
  browser: Browser;
  filters: Filters;
};

type ListItem =
  | { kind: 'col-header' }
  | { kind: 'group'; data: LibraryGroup }
  | { kind: 'media'; data: MediaItem };

export function LibraryBrowser({ browser, filters }: Props) {
  const colors = useColors();
  const libraryColWidths = useUiStore((s) => s.libraryColWidths);
  const setLibraryColWidth = useUiStore((s) => s.setLibraryColWidth);
  const isFlatten = filters.typeFilter === 'flatten';
  const [bulkTmdbVisible, setBulkTmdbVisible] = useState(false);
  const currentGroupId = browser.mainQuery.data?.id ?? undefined;

  // ── List data ──────────────────────────────────────────────────────────────

  const sourceItems: MediaItem[] = filters.isSearching
    ? (browser.searchQuery.data?.items ?? [])
    : isFlatten
    ? (browser.flattenQuery.data?.items ?? [])
    : browser.items;

  const filteredMedia = filters.sortItems(
    filters.applyTagFilter(
      filters.applyTypeFilter(sourceItems).filter(
        (m) => !filters.showFavoritesOnly || m.is_favorite,
      ),
    ),
  );

  const childContentType = filters.typeFilter === 'video-tv' ? 'video' : filters.typeFilter;
  const rawChildren: LibraryGroup[] =
    filters.isSearching
      ? browser.searchGroups
      : isFlatten
      ? []
      : filters.typeFilter === 'all' || filters.typeFilter === 'groups'
      ? browser.children
      : browser.children.filter((g) => g.content_type === childContentType);

  const visibleChildren: LibraryGroup[] = filters.sortCol === 'title'
    ? [...rawChildren].sort((a, b) => {
        const cmp = (a.name ?? '').localeCompare(b.name ?? '', undefined, { sensitivity: 'base' });
        return filters.sortDir === 'desc' ? -cmp : cmp;
      })
    : rawChildren;

  const showColHeader = !browser.selecting && filters.typeFilter !== 'groups' && !isFlatten;

  const listItems: ListItem[] = [
    ...(showColHeader ? [{ kind: 'col-header' as const }] : []),
    ...(filters.typeFilter === 'groups'
      ? visibleChildren.map((g) => ({ kind: 'group' as const, data: g }))
      : [
          ...visibleChildren.map((g) => ({ kind: 'group' as const, data: g })),
          ...filteredMedia.map((m) => ({ kind: 'media' as const, data: m })),
        ]),
  ];

  const selectableItems = filteredMedia;
  const selectedMediaItems = filteredMedia.filter((m) => browser.selected.has(m.id));
  const selType = selectionType(selectedMediaItems);
  const bulkTmdbItems = selectedMediaItems.filter((m) => m.type === 'video');

  const mediaTypeFilter =
    filters.typeFilter === 'groups' || isFlatten ? 'all' : (filters.typeFilter as 'all' | 'audio' | 'video' | 'video-tv');

  const browseRoute =
    currentGroupId != null
      ? (`/library/browse?groupId=${currentGroupId}` as const)
      : '/library/browse';

  // ── Loading / error states ─────────────────────────────────────────────────

  if (browser.mainQuery.isLoading) return <ActivityIndicator className="flex-1" />;

  if (browser.mainQuery.isError) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <Text className="text-base text-text-secondary">Could not load.</Text>
      </View>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
    <Drawer
      open={filters.tagFilterOpen}
      onOpen={() => filters.setTagFilterOpen(true)}
      onClose={() => filters.setTagFilterOpen(false)}
      drawerPosition="left"
      drawerType="slide"
      drawerStyle={{ width: 280 }}
      renderDrawerContent={() => (
        <TagFilterPanel filter={filters.tagFilter} onChange={filters.setTagFilter} />
      )}
    >
      <View className="flex-1">
        <LibrarySearchBar
          value={filters.searchQuery}
          onChangeText={filters.setSearchQuery}
          onClear={filters.clearSearch}
          placeholder="Search…"
          className="bg-background border-b border-border"
        />

        {/* Filter bar */}
        <View className="flex-row items-center px-3 py-1.5 gap-2 border-b border-hairline border-border">
          {/* Segmented type selector */}
          <View className="flex-row rounded-[10px] border-hairline overflow-hidden bg-pill-background border-pill-border">
            {([
              'all', 'audio', 'video', 'video-tv',
              ...(browser.children.length > 0 ? (['groups', 'flatten'] as const) : []),
            ] as const).map((f) => (
              <Pressable
                key={f}
                onPress={() => filters.setTypeFilter(filters.typeFilter === f ? 'all' : f)}
                className={`px-3.5 py-1 ${filters.typeFilter === f ? 'bg-accent' : ''}`}
              >
                <Text className={`text-sm ${filters.typeFilter === f ? 'text-white font-semibold' : 'text-text-secondary'}`}>
                  {f === 'all' ? 'All' : f === 'audio' ? 'Audio' : f === 'video' ? 'Video' : f === 'video-tv' ? 'TV' : f === 'groups' ? 'Groups' : 'Flatten'}
                </Text>
              </Pressable>
            ))}
          </View>

          <StandardButton
            icon={{ name: filters.showFavoritesOnly ? 'heart' : 'heart-o', size: 15, color: filters.showFavoritesOnly ? danger : colors.iconSecondary }}
            onPress={() => filters.setShowFavoritesOnly((v) => !v)}
            className="px-1"
          />
          <StandardButton
            icon={{ name: 'filter', size: 15, color: filters.hasTagFilter ? accent : colors.iconSecondary }}
            onPress={() => filters.setTagFilterOpen((v) => !v)}
            className="px-1"
          />

          <View className="w-[1px] self-stretch bg-pill-border" />
          <View className="flex-1" />

          <Pressable
            onPress={() => {
              if (browser.selecting) { filters.clearSearch(); browser.cancelSelect(); }
              else browser.setSelecting(true);
            }}
            hitSlop={8}
            className="px-1"
          >
            <Text className={`text-[14px] ${browser.selecting ? 'text-text-secondary' : 'text-accent'}`}>
              Select
            </Text>
          </Pressable>
        </View>

        {(filters.isSearching && browser.searchQuery.isLoading) ||
        (isFlatten && browser.flattenQuery.isLoading) ? (
          <ActivityIndicator className="flex-1" />
        ) : (
          <FlatList
            data={listItems}
            stickyHeaderIndices={showColHeader ? [0] : undefined}
            keyExtractor={(item) => item.kind === 'col-header' ? 'col-header' : `${item.kind}-${item.data.id}`}
            renderItem={({ item }) => {
              if (item.kind === 'col-header') {
                return (
                  <LibraryColumnHeader
                    typeFilter={mediaTypeFilter as 'all' | 'audio' | 'video' | 'video-tv'}
                    sortCol={filters.sortCol}
                    sortDir={filters.sortDir}
                    onSort={filters.handleSort}
                    colWidths={libraryColWidths}
                    onResizeCol={setLibraryColWidth}
                  />
                );
              }
              if (item.kind === 'group') {
                return (
                  <GroupListItem
                    group={item.data}
                    onPress={() => !browser.selecting && router.push(`/library/group/${item.data.id}`)}
                    onActions={browser.selecting ? undefined : () => browser.setActionsGroup(item.data)}
                    typeFilter={filters.typeFilter === 'groups' ? 'groups' : (filters.typeFilter as 'all' | 'audio' | 'video')}
                    selecting={browser.selecting}
                    selected={browser.selectedGroups.has(item.data.id!)}
                    colWidths={libraryColWidths}
                    onSelect={() => browser.toggleGroup(item.data.id!, browser.children)}
                    {...browser.drag.getDragProps(item.data.id!)}
                  />
                );
              }
              return (
                <MediaListItem
                  item={item.data}
                  onPress={() => !browser.selecting && router.push(`/library/item/${item.data.id}`)}
                  onActions={() => browser.setActionsItem(item.data)}
                  onFavorite={() => browser.toggleFavorite.mutate(item.data.id)}
                  typeFilter={mediaTypeFilter}
                  selecting={browser.selecting}
                  selected={browser.selected.has(item.data.id)}
                  onSelect={() => browser.toggle(item.data.id, filteredMedia)}
                  colWidths={libraryColWidths}
                  pathLabel={
                    isFlatten && browser.groupPathMap
                      ? (browser.groupPathMap.get(item.data.group_id ?? (currentGroupId ?? -1)) ?? '')
                      : undefined
                  }
                />
              );
            }}
            ListEmptyComponent={
              <View className="flex-1 items-center justify-center gap-3">
                <Text className="text-base text-text-secondary">
                  {filters.isSearching ? 'No results.' : 'Nothing here.'}
                </Text>
              </View>
            }
          />
        )}

        {browser.selecting && (
          <SelectionFooter
            selected={browser.selected}
            selectedGroups={browser.selectedGroups}
            selectableItems={selectableItems}
            groups={browser.children}
            setSelected={browser.setSelected}
            selType={selType}
            confirmRemove={browser.confirmRemove}
            setConfirmRemove={browser.setConfirmRemove}
            bulkRemovePending={browser.bulkRemove.isPending}
            bulkRemoveError={browser.bulkRemove.isError}
            onBulkRemove={() => browser.bulkRemove.mutate()}
            onMoveGroup={() => browser.setMoveGroupVisible(true)}
            onAddToPlaylist={() => browser.setAddToPlaylistVisible(true)}
            onBulkEdit={() => browser.setBulkEditVisible(true)}
          />
        )}
      </View>
    </Drawer>

      {/* FAB sheet */}
      <BottomSheet visible={browser.fabVisible} onClose={() => browser.setFabVisible(false)}>
        <Pressable
          className="flex-row items-center py-3.5 gap-3.5 border-b border-hairline border-border"
          onPress={() => { browser.setFabVisible(false); browser.setCreateGroupVisible(true); }}
        >
          <FontAwesome name="folder" size={18} color={colors.icon} style={{ width: 22, textAlign: 'center' }} />
          <Text className="text-lg text-text">Create Group</Text>
        </Pressable>
        <Pressable
          className="flex-row items-center py-3.5 gap-3.5 border-b border-hairline border-border"
          onPress={() => { browser.setFabVisible(false); browser.setAddVisible(true); }}
        >
          <FontAwesome name="file-o" size={18} color={colors.icon} style={{ width: 22, textAlign: 'center' }} />
          <Text className="text-lg text-text">Add File by Path</Text>
        </Pressable>
        <Pressable
          className="flex-row items-center py-3.5 gap-3.5 border-b border-hairline border-border"
          onPress={() => { browser.setFabVisible(false); router.push(browseRoute); }}
        >
          <FontAwesome name="folder-open-o" size={18} color={colors.icon} style={{ width: 22, textAlign: 'center' }} />
          <Text className="text-lg text-text">Browse Server Files</Text>
        </Pressable>
        <Pressable
          className="flex-row items-center py-3.5 gap-3.5 border-b border-hairline border-border"
          onPress={() => {
            browser.setFabVisible(false);
            const uploadRoute = currentGroupId != null
              ? `/library/browse?mode=upload&groupId=${currentGroupId}`
              : '/library/browse?mode=upload';
            router.push(uploadRoute as any);
          }}
        >
          <FontAwesome name="upload" size={18} color={colors.icon} style={{ width: 22, textAlign: 'center' }} />
          <Text className="text-lg text-text">Upload File</Text>
        </Pressable>
      </BottomSheet>

      {/* Create group sheet */}
      <BottomSheet
        visible={browser.createGroupVisible}
        onClose={() => browser.setCreateGroupVisible(false)}
        title="Create Group"
        keyboardAvoiding
        gap={12}
      >
        <TextInput
          className="border border-border rounded-lg px-3 py-2.5 text-base text-text bg-background"
          value={browser.newGroupName}
          onChangeText={browser.setNewGroupName}
          placeholder="Group name"
          placeholderTextColor={colors.textDim}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
        />
        {browser.createGroup.isError && <Text className="text-[14px] text-danger">Could not create group.</Text>}
        <Pressable
          className={`bg-accent py-3.5 rounded-[10px] items-center ${(!browser.newGroupName.trim() || browser.createGroup.isPending) ? 'opacity-40' : ''}`}
          onPress={() => browser.createGroup.mutate()}
          disabled={!browser.newGroupName.trim() || browser.createGroup.isPending}
        >
          {browser.createGroup.isPending
            ? <ActivityIndicator color="#fff" size="small" />
            : <Text className="text-white text-lg font-semibold">Create</Text>}
        </Pressable>
      </BottomSheet>

      {/* Add file sheet */}
      <BottomSheet
        visible={browser.addVisible}
        onClose={() => browser.setAddVisible(false)}
        title="Add to Library"
        keyboardAvoiding
        gap={12}
      >
        <Text className="text-sm font-semibold uppercase text-text-secondary" style={{ letterSpacing: 0.5 }}>
          Server file path
        </Text>
        <TextInput
          className="border border-border rounded-lg px-3 py-2.5 text-base text-text bg-background"
          value={browser.filePath}
          onChangeText={browser.setFilePath}
          placeholder="/path/to/file.mp3"
          placeholderTextColor={colors.textDim}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {browser.addItem.isError && <Text className="text-[14px] text-danger">Could not add file. Check the path and try again.</Text>}
        <Pressable
          className={`bg-accent py-3.5 rounded-[10px] items-center ${(!browser.filePath.trim() || browser.addItem.isPending) ? 'opacity-40' : ''}`}
          onPress={() => browser.addItem.mutate()}
          disabled={!browser.filePath.trim() || browser.addItem.isPending}
        >
          {browser.addItem.isPending
            ? <ActivityIndicator color="#fff" size="small" />
            : <Text className="text-white text-lg font-semibold">Add File</Text>}
        </Pressable>
      </BottomSheet>

      <GroupActionsSheet
        group={browser.actionsGroup}
        siblings={browser.children.filter((g) => g.id !== browser.actionsGroup?.id)}
        onClose={() => browser.setActionsGroup(null)}
      />
      <MediaActionsSheet item={browser.actionsItem} onClose={() => browser.setActionsItem(null)} />

      <MoveToGroupSheet
        visible={browser.moveGroupVisible}
        onClose={() => browser.setMoveGroupVisible(false)}
        onSelect={(id) => browser.bulkMove.mutate(id)}
        isPending={browser.bulkMove.isPending}
        subgroups={browser.children.filter((g) => !browser.selectedGroups.has(g.id!))}
        newGroupParentId={currentGroupId}
        parentOption={
          browser.parentId !== null
            ? { id: browser.parentId, label: 'Up one level' }
            : undefined
        }
      />

      <AddToPlaylistSheet
        visible={browser.addToPlaylistVisible}
        mediaIds={Array.from(browser.selected)}
        onClose={() => browser.setAddToPlaylistVisible(false)}
      />

      <BulkEditSheet
        visible={browser.bulkEditVisible}
        items={selectedMediaItems}
        onClose={() => browser.setBulkEditVisible(false)}
        onSave={(fields) => browser.bulkEdit.mutate(fields)}
        isPending={browser.bulkEdit.isPending}
        isError={browser.bulkEdit.isError}
        onAutoFill={(items) => browser.autoFill.mutate(items)}
        isAutoFillPending={browser.autoFill.isPending}
        onBulkTmdb={selType === 'video' ? () => { browser.setBulkEditVisible(false); setBulkTmdbVisible(true); } : undefined}
        groupId={currentGroupId}
      />

      <BulkTmdbImportSheet
        visible={bulkTmdbVisible}
        items={bulkTmdbItems}
        onClose={() => setBulkTmdbVisible(false)}
      />
    </>
  );
}
