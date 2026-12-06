import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { onOutboxDelivered, undeliveredItems, useOutboxItems } from '@/lib/outbox';
import { useAuthStore } from '@/store/auth';

import type {
  DocReplyPreviewLite,
  MessageReplyPreview,
} from './use-direct-messages';

// History page size — matches the backend default `take` for group messages.
const GROUP_PAGE_SIZE = 50;

// ─── Group entities ───────────────────────────────────────────────────────

export interface GroupManager {
  id: string;
  manager: {
    id: string;
    firstName: string;
    lastName: string | null;
    avatar: string | null;
    email: string | null;
    role: string;
    status?: string | null;
    statusUntil?: string | null;
  };
}

// Shape returned by GET /groups/managers — raw Group rows with creator +
// managers includes (see groups.service.findAllManagersGroups).
export interface ManagerGroup {
  id: string;
  name: string;
  avatar: string | null;
  type: string;
  createdBy: string;
  creator: {
    id: string;
    firstName: string;
    lastName: string | null;
    avatar: string | null;
    role: string;
    status?: string | null;
    statusUntil?: string | null;
  } | null;
  managers: GroupManager[];
}

// One entry of GET /group-messages/unread — per-group unread count for the
// current user's non-DRIVERS groups. Used to badge the manager Groups list.
export interface GroupUnreadItem {
  groupId: string;
  name: string;
  unreadCount: number;
  latestMessage: {
    content: string;
    senderName: string;
    senderId: string;
    createdAt: string;
  } | null;
}

// GET /group-messages/unread returns { total, items } — total is the
// pre-summed unread across all the user's groups.
export interface GroupUnreadSummary {
  total: number;
  items: GroupUnreadItem[];
}

// ─── Group messages ───────────────────────────────────────────────────────

export interface GroupMessageReplyPreview {
  id: string;
  content: string;
  deletedAt: string | null;
  sender: { id: string; firstName: string; lastName: string | null };
}

export interface GroupMessage {
  id: string;
  groupId: string;
  senderId: string;
  content: string;
  /** System-authored notices ("added X") — rendered centred & muted. */
  isSystem?: boolean;
  createdAt: string;
  deletedAt?: string | null;
  editedAt?: string | null;
  replyToId?: string | null;
  replyTo?: GroupMessageReplyPreview | null;
  replyToDocumentId?: string | null;
  // Re-use the same lite preview shape — file fields match GroupDoc rows
  // sufficiently for quoting.
  replyToDocument?: DocReplyPreviewLite | null;
  sender: { id: string; firstName: string; lastName: string | null; role: string };
  reactions?: { id: string; userId: string; emoji: string }[];
  /** Still in the offline outbox / refused by the server. */
  pending?: boolean;
  failed?: boolean;
}

// ─── Query keys ───────────────────────────────────────────────────────────

export const groupKeys = {
  list: ['manager-groups'] as const,
  driverList: ['driver-groups'] as const,
  detail: (id: string) => ['manager-groups', id] as const,
  messages: (groupId: string) => ['group-messages', groupId] as const,
  unread: ['group-unread-summary'] as const,
};

// ─── Driver groups (company-wide all-drivers group) ───────────────────────

export interface DriverGroup {
  id: string;
  name: string;
  avatar: string | null;
  type: string;
  memberCount: number;
  unreadCount: number;
}

/**
 * The groups a driver belongs to. Backed by the driver-only `/driver-groups`
 * endpoint (the manager `/groups` routes are role-locked). Today this returns
 * the single company-wide "All Drivers" group, created lazily server-side.
 */
export function useDriverGroups() {
  return useQuery<DriverGroup[]>({
    queryKey: groupKeys.driverList,
    queryFn: async () => {
      const res = await api.get('/driver-groups');
      return res.data;
    },
  });
}

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * Groups the current user is a member of. For drivers the API returns only
 * groups they belong to — the same endpoint is used by managers on the web
 * (privacy is enforced on the backend, not the client).
 */
export function useGroups() {
  return useQuery<ManagerGroup[]>({
    queryKey: groupKeys.list,
    queryFn: async () => {
      const res = await api.get('/groups/managers');
      return res.data;
    },
  });
}

/**
 * Create a managers' group and add the picked members — the web's "New group"
 * dialog (POST /groups, then POST /groups/:id/managers/:managerId each). The
 * creator is added by the server.
 */
export function useCreateGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, memberIds }: { name: string; memberIds: string[] }) => {
      const res = await api.post<{ id: string; name: string }>('/groups', {
        name,
        type: 'MANAGERS',
      });
      const group = res.data;
      await Promise.all(
        memberIds.map((managerId) => api.post(`/groups/${group.id}/managers/${managerId}`)),
      );
      return group;
    },
    // Also when adding a member failed half-way: the group itself exists.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: groupKeys.list });
    },
  });
}

/**
 * Per-group unread counts for the current manager's groups (non-DRIVERS).
 * Backs the unread badges on the Groups tab + list rows.
 */
export function useGroupUnread() {
  return useQuery<GroupUnreadSummary>({
    queryKey: groupKeys.unread,
    queryFn: async () => {
      const res = await api.get('/group-messages/unread');
      return res.data;
    },
  });
}

/**
 * Call once globally (in the manager layout) so the group unread badge + bell
 * stay live even when no group screen is open — invalidates the unread summary
 * on any incoming group message/document. The backend joins every group room on
 * connect, so `new_group_message` reaches us app-wide.
 */
export function useGroupUnreadSync() {
  const queryClient = useQueryClient();
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    if (!token) return;
    const socket = getSocket(token);
    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: groupKeys.unread });
    };
    socket.on('new_group_message', invalidate);
    socket.on('new_group_document', invalidate);
    socket.on('group_messages_read', invalidate);
    // Catch up after any (re)connect — events missed while the app was
    // backgrounded / the socket was down would otherwise only show on reload.
    socket.on('connect', invalidate);
    return () => {
      socket.off('new_group_message', invalidate);
      socket.off('new_group_document', invalidate);
      socket.off('group_messages_read', invalidate);
      socket.off('connect', invalidate);
    };
  }, [queryClient, token]);
}

export function useGroup(id: string) {
  return useQuery<ManagerGroup>({
    queryKey: groupKeys.detail(id),
    queryFn: async () => {
      // The backend doesn't expose a single-group endpoint — pick from list.
      const res = await api.get('/groups/managers');
      const groups: ManagerGroup[] = res.data;
      return groups.find((g) => g.id === id)!;
    },
    enabled: !!id,
  });
}

export function useGroupMessages(groupId: string) {
  const query = useQuery<GroupMessage[]>({
    queryKey: groupKeys.messages(groupId),
    queryFn: async () => {
      const res = await api.get(`/group-messages/${groupId}`);
      return res.data;
    },
    enabled: !!groupId,
  });
  // Unsent messages (offline outbox) ride along after the delivered ones.
  const outbox = useOutboxItems('group', groupId);
  const me = useAuthStore((s) => s.user);
  const data = useMemo(() => {
    if (outbox.length === 0 || !me) return query.data;
    // Already echoed back by the server → shown once, as the saved message.
    const waiting = undeliveredItems(outbox, query.data, me.id);
    if (waiting.length === 0) return query.data;
    const pending = waiting.map<GroupMessage>((i) => ({
      id: `pending:${i.clientId}`,
      groupId: i.scopeId,
      senderId: me.id,
      content: i.content,
      createdAt: i.createdAt,
      replyToId: i.replyToId,
      replyToDocumentId: i.replyToDocumentId,
      sender: { id: me.id, firstName: me.firstName, lastName: me.lastName ?? null, role: me.role },
      pending: i.status === 'pending',
      failed: i.status === 'failed',
    }) as GroupMessage);
    return [...(query.data ?? []), ...pending];
  }, [query.data, outbox, me]);

  // The server's answer to an outbox send: show the saved message even when
  // the socket echo was missed (the socket had just reconnected).
  const qc = useQueryClient();
  useEffect(() => {
    if (!groupId) return;
    return onOutboxDelivered((item, res) => {
      if (item.kind !== 'group' || item.scopeId !== groupId) return;
      const msg = res as unknown as GroupMessage;
      qc.setQueryData<GroupMessage[]>(groupKeys.messages(groupId), (prev) =>
        !prev || prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
      );
    });
  }, [qc, groupId]);
  return { ...query, data } as typeof query;
}

/**
 * Older-history pagination for a group chat — mirror of
 * `useLoadOlderDirectMessages`. Reads the cache, fetches the page before the
 * oldest held message, and merges it in (the screen re-sorts by date).
 * `hasMore` flips off once a short page comes back.
 */
export function useLoadOlderGroupMessages(groupId: string) {
  const qc = useQueryClient();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const loadingRef = useRef(false);

  // Fresh pagination state whenever the group changes: state during render,
  // the in-flight ref in an effect (refs can't be written in render).
  const [pagedFor, setPagedFor] = useState(groupId);
  if (groupId !== pagedFor) {
    setPagedFor(groupId);
    setHasMore(true);
    setLoadingOlder(false);
  }
  useEffect(() => {
    loadingRef.current = false;
  }, [groupId]);

  const loadOlder = useCallback(async () => {
    if (!groupId || loadingRef.current || !hasMore) return;
    const current =
      qc.getQueryData<GroupMessage[]>(groupKeys.messages(groupId)) ?? [];
    if (current.length === 0) return;
    const oldest = current.reduce((a, b) =>
      new Date(a.createdAt).getTime() <= new Date(b.createdAt).getTime() ? a : b,
    );
    loadingRef.current = true;
    setLoadingOlder(true);
    try {
      const res = await api.get<GroupMessage[]>(`/group-messages/${groupId}`, {
        params: { before: oldest.createdAt, take: GROUP_PAGE_SIZE },
      });
      const older = res.data ?? [];
      if (older.length > 0) {
        qc.setQueryData<GroupMessage[]>(
          groupKeys.messages(groupId),
          (prev = []) => {
            const seen = new Set(prev.map((m) => m.id));
            const fresh = older.filter((m) => !seen.has(m.id));
            return fresh.length ? [...fresh, ...prev] : prev;
          },
        );
      }
      if (older.length < GROUP_PAGE_SIZE) setHasMore(false);
    } catch (e) {
      console.warn('[group] loadOlder failed', e);
    } finally {
      loadingRef.current = false;
      setLoadingOlder(false);
    }
  }, [groupId, hasMore, qc]);

  return { loadOlder, loadingOlder, hasMore };
}

// Reference preserved so the import is used downstream even when only msg
// previews are quoted — kept here to mirror DM exports.
export type { MessageReplyPreview };

// ─── Mutations ────────────────────────────────────────────────────────────

export function useMarkGroupRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (groupId: string) => {
      const res = await api.post(`/group-messages/${groupId}/read`);
      return res.data;
    },
    onSuccess: (_, groupId) => {
      queryClient.invalidateQueries({ queryKey: groupKeys.messages(groupId) });
      queryClient.invalidateQueries({ queryKey: groupKeys.unread });
      // Refresh the driver group list so the Groups tab badge clears.
      queryClient.invalidateQueries({ queryKey: groupKeys.driverList });
    },
  });
}

export function useDeleteGroupMessage() {
  return useMutation({
    mutationFn: async (messageId: string) => {
      await api.delete(`/group-messages/messages/${messageId}`);
    },
  });
}

// 15-min edit window — author-only, server-enforced.
export function useEditGroupMessage(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, content }: { id: string; content: string }) => {
      const res = await api.patch(`/group-messages/messages/${id}`, {
        content,
      });
      return res.data as GroupMessage;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<GroupMessage[]>(
        groupKeys.messages(groupId),
        (old = []) =>
          old.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)),
      );
    },
  });
}
