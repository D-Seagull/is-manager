import { DocThumb, docThumbSource } from '@/components/doc-thumb';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  // eslint-disable-next-line no-restricted-imports -- inverted chat timeline — the composer owns the bottom inset
  FlatList,
  Keyboard,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmojiPickerSheet } from '@/components/emoji-picker-sheet';

import { AudioDocRow } from '@/components/audio-doc-row';
import { ChatBackground } from '@/components/chat-background';
import { MessageActionsSheet, type MessageActions } from '@/components/message-actions-sheet';
import { UserCardSheet } from '@/components/user-card-sheet';
import { MessageQuote } from '@/components/message-quote';
import { LinkedText } from '@/components/linked-text';
import { MessageReactionsCluster } from '@/components/message-reactions';
import {
  useVoiceRecorder,
  VoiceMicButton,
  VoicePreviewBar,
  VoiceRecordingBar,
  VoiceSendButton,
  type VoiceFile,
} from '@/components/voice-recorder';
import { VoiceMessagePlayer } from '@/components/voice-message-player';
import { ScreenPlaceholder } from '@/components/screen-placeholder';
import { TripHeader } from '@/components/trip-header';
import { OutboxMark } from '@/components/outbox-mark';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { InsetFlatList } from '@/components/inset-list';
import { PhotoGallery } from '@/components/photo-gallery';
import { AlbumGrid } from '@/components/album-grid';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useClearChatNotifications } from '@/hooks/use-clear-chat-notifications';
import { useComposerBottomPadding } from '@/hooks/use-composer-bottom-padding';
import { ChatArchiveModal } from '@/components/chat-archive-modal';
import { documentKeys, useTripDocuments, useUploadDocuments } from '@/hooks/use-documents';
import { useTripChatArchive } from '@/hooks/use-trip-archive';
import { useTrip } from '@/hooks/use-trip';
import { ChatMessage, useTripChat } from '@/hooks/use-trip-chat';
import { useFocusMessage } from '@/hooks/use-focus-message';
import { openRemoteFile, readableFileName } from '@/lib/open-file';
import { albumSizes, groupAlbums } from '@/lib/albums';
import { compressPhotos, pickedPhotos, PICKER_QUALITY } from '@/lib/compress-photo';
import { UploadOverlay } from '@/components/upload-overlay';
import {
  addToDocList,
  isPendingDoc,
  type LocalFile,
  sendFiles,
  stableKey,
  useMergedUploads,
} from '@/lib/upload-outbox';
import { useQueryClient } from '@tanstack/react-query';
import { EDIT_WINDOW_MS } from '@/lib/constants';
import { DriverDocument } from '@/lib/documents-api';
import { fullName } from '@/lib/format';
import { formatTime } from '@/lib/format-date';
import { systemMessageText } from '@/lib/system-message';
import { useUser } from '@/store/auth';
import { uploadErrorText } from '@/lib/upload-error';

type ReplyTarget = {
  id: string;
  targetType: 'msg' | 'doc';
  senderName: string | null;
  content: string;
  isDeleted: boolean;
};
type EditingState = { id: string; original: string };
// Files sent in one message (same batchId) are one "album" item: `data` is
// its first file (position, reactions), `docs` all of them.
type TimelineItem =
  | { kind: 'msg'; data: ChatMessage; ts: number }
  | { kind: 'doc'; data: DriverDocument; ts: number }
  | { kind: 'album'; data: DriverDocument; docs: DriverDocument[]; ts: number };

export function TripChat({
  tripId,
  isFocused,
  loading,
  focusMessageId,
  driverId,
}: {
  tripId: string | null;
  /** The truck's driver — with no trip, the chat tab offers a direct message to them. */
  driverId?: string | null;
  isFocused: boolean;
  loading?: boolean;
  /** From a push tap: scroll to this message and flash it. */
  focusMessageId?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const c = Colors[useColorScheme() ?? 'light'];
  // Safe-area pad when the keyboard is closed, small gap when it's open.
  const me = useUser();
  const myId = me?.id ?? '';

  const nearBottomRef = useRef(true);
  const listRef = useRef<FlatList>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const chat = useTripChat(tripId, { isFocused, nearBottomRef });
  // Chat open on screen → its message banners leave the notification tray.
  useClearChatNotifications(tripId ? { tripId } : null, isFocused, chat.messages.length);
  const { data: trip } = useTrip(tripId);
  const { data: documents = [] } = useTripDocuments(tripId);
  // Stored files + the ones still on their way from this phone.
  const uploadConversation = `trip:${tripId}`;
  const shownDocs = useMergedUploads(documents, uploadConversation, me?.id);
  const queryClient = useQueryClient();
  const { data: archiveSessions = [] } = useTripChatArchive(tripId);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);

  // Писати в тріп-чат може лише ПОТОЧНИЙ менеджер/водій рейсу. Якщо менеджера
  // змінили — цей чат стає лише для перегляду (як у вебі: isActiveParticipant).
  const isActiveParticipant = !!trip && (trip.manager?.id === myId || trip.driver?.id === myId);
  const uploadDocs = useUploadDocuments();

  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ReplyTarget | null>(null);
  const [editing, setEditing] = useState<EditingState | null>(null);
  // Re-read the keyboard when the composer's mode changes: Reply / Edit come
  // from a sheet that can hide the keyboard without telling this window.
  const composerPad = useComposerBottomPadding(replyingTo?.id ?? editing?.id ?? null);
  // Index into `galleryPhotos` of the photo open in the gallery, or null.
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const [sheetFor, setSheetFor] = useState<ChatMessage | null>(null);
  const [cardUserId, setCardUserId] = useState<string | null>(null);
  const [docSheetFor, setDocSheetFor] = useState<DriverDocument | null>(null);

  const data = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [
      ...chat.messages.map((m) => ({ kind: 'msg' as const, data: m, ts: new Date(m.createdAt).getTime() })),
      ...groupAlbums(shownDocs).map((g): TimelineItem => {
        const ts = new Date(g[0].createdAt).getTime();
        return g.length > 1
          ? { kind: 'album', data: g[0], docs: g, ts }
          : { kind: 'doc', data: g[0], ts };
      }),
    ];
    return items.sort((a, b) => b.ts - a.ts);
  }, [chat.messages, shownDocs]);

  // Opened from a push: scroll to that message and flash it for a moment.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const indexOfItem = useCallback(
    (id: string) =>
      data.findIndex(
        (it) =>
          it.data.id === id ||
          (it.kind === 'album' && it.docs.some((d) => d.id === id)),
      ),
    [data],
  );
  const scrollToMessage = useCallback(
    (id: string) => {
      const index = indexOfItem(id);
      if (index < 0) return;
      listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
      setHighlightId(id);
      setTimeout(() => setHighlightId((h) => (h === id ? null : h)), 1500);
    },
    [indexOfItem],
  );

  // Tap on a quote → jump to the original. If it is older than the loaded
  // history, pull older pages until it shows up (capped at 20 pages).
  const pendingJumpRef = useRef<{ id: string; pages: number } | null>(null);
  const [jumpTick, setJumpTick] = useState(0);
  const { hasMore, loadingOlder, loadOlder } = chat;
  const jumpToQuoted = (id: string) => {
    if (indexOfItem(id) >= 0) {
      scrollToMessage(id);
      return;
    }
    if (!hasMore) return;
    pendingJumpRef.current = { id, pages: 0 };
    setJumpTick((n) => n + 1);
  };
  useEffect(() => {
    const p = pendingJumpRef.current;
    if (!p) return;
    if (indexOfItem(p.id) >= 0) {
      pendingJumpRef.current = null;
      scrollToMessage(p.id);
      return;
    }
    if (loadingOlder) return;
    if (!hasMore || p.pages >= 20) {
      pendingJumpRef.current = null;
      return;
    }
    p.pages += 1;
    void loadOlder();
  }, [jumpTick, indexOfItem, hasMore, loadingOlder, loadOlder, scrollToMessage]);
  // Stable prop for the memoised bubbles: always calls the latest closure.
  const jumpRef = useRef(jumpToQuoted);
  useEffect(() => {
    jumpRef.current = jumpToQuoted;
  });
  const onReplyJump = useCallback((id: string) => jumpRef.current(id), []);

  useFocusMessage(
    focusMessageId,
    data,
    (it, id) =>
      it.data.id === id ||
      (it.kind === 'album' && it.docs.some((d) => d.id === id)),
    scrollToMessage,
  );

  // A quoted file that belongs to an album reads "Album · N files".
  const albumSize = useMemo(() => albumSizes(documents), [documents]);
  const docLabel = useCallback(
    (d: { fileName: string; batchId?: string | null; fileType?: string }) => {
      if (d.fileType === 'AUDIO') return `🎤 ${t('voice.message')}`;
      const count = d.batchId ? albumSize.get(d.batchId) : undefined;
      return count ? t('common.album', { count }) : d.fileName;
    },
    [albumSize, t],
  );

  // Every photo of this trip, oldest first — the gallery flips through all
  // of them, starting at the one tapped.
  const galleryPhotos = useMemo(
    () =>
      documents
        .filter((d) => d.fileType === 'PHOTO' && !d.deletedAt && d.signedUrl)
        // id breaks ties so an album flips in the same order as its grid.
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
            a.id.localeCompare(b.id),
        )
        .map((d) => ({ id: d.id, uri: d.signedUrl, thumbUri: d.thumbUrl, fileName: d.fileName })),
    [documents],
  );

  const openDoc = useCallback(
    async (doc: DriverDocument) => {
      if (doc.fileType === 'PHOTO') {
        const i = galleryPhotos.findIndex((p) => p.id === doc.id);
        if (i < 0) return;
        if (docsOpen) {
          // From the documents sheet: iOS won't show a Modal while another
          // one is still closing — close it, then open.
          setDocsOpen(false);
          setTimeout(() => setGalleryIndex(i), 400);
        } else {
          setGalleryIndex(i);
        }
        return;
      }
      try {
        await openRemoteFile(doc);
      } catch (e) {
        Alert.alert(t('documents.cannotOpen', 'Не вдалося відкрити'), (e as Error).message);
      }
    },
    [t, galleryPhotos, docsOpen],
  );

  // Stable per-list callbacks so the memoized bubbles below don't re-render on
  // every parent update (typing, presence ticks, new messages).
  const handleMsgLongPress = useCallback((m: ChatMessage) => setSheetFor(m), []);
  const handleDocLongPress = useCallback((d: DriverDocument) => setDocSheetFor(d), []);

  // Voice message: recorded in the composer, sent at once as its own bubble.
  // A hook, so it stays above the `!tripId` early return (the hook count must
  // not change when the trip id arrives — that crashed the chat on open).
  // Files show in the chat at once and upload in the background
  // (lib/upload-outbox); `prepare` (photo compression) runs inside the job.
  const sendDocs = (input: {
    files: LocalFile[];
    prepare?: () => Promise<LocalFile[]>;
    durationMs?: number | null;
    waveform?: string | null;
  }) => {
    if (!me || !tripId) return;
    const id = tripId;
    sendFiles<DriverDocument>({
      conversation: uploadConversation,
      files: input.files,
      prepare: input.prepare,
      meId: me.id,
      serverDocs: documents,
      durationMs: input.durationMs,
      waveform: input.waveform,
      extra: {
        tripId: id,
        fileUrl: '',
        uploader: { id: me.id, firstName: me.firstName, lastName: me.lastName ?? null, role: me.role },
      },
      upload: (files, onProgress) =>
        uploadDocs.mutateAsync({
          tripId: id,
          files,
          durationMs: input.durationMs,
          waveform: input.waveform,
          onProgress,
        }),
      onSent: (real) =>
        queryClient.setQueryData<DriverDocument[]>(documentKeys.trip(id), (old) =>
          addToDocList(old, real),
        ),
      onError: (e) =>
        Alert.alert(t('documents.uploadFailed', 'Помилка завантаження'), uploadErrorText(e, t)),
    });
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const sendVoice = (file: VoiceFile, durationMs: number, waveform: string | null) => {
    sendDocs({
      files: [{ uri: file.uri, name: file.name, mimeType: file.mimeType }],
      durationMs,
      waveform,
    });
  };
  const voice = useVoiceRecorder(
    (file, durationMs, waveform) => sendVoice(file, durationMs, waveform),
  );

  if (!tripId) {
    // Поки трак/рейс ще вантажиться — показуємо лоадер, а не «немає рейсу»
    // (інакше на повільному з'єднанні блимає хибне повідомлення).
    if (loading) {
      return (
        <View style={[styles.center, { backgroundColor: c.background }]}>
          <ActivityIndicator color={c.primary} />
        </View>
      );
    }
    return (
      <ScreenPlaceholder
        icon="chatbubbles-outline"
        title={t('tripChat.noTrip.title', 'Немає активного рейсу')}
        subtitle={t('tripChat.noTrip.subtitle', 'Чат з’явиться, коли машині призначать рейс.')}
        action={
          driverId
            ? {
                label: t('tripChat.noTrip.writeDriver', 'Написати водієві'),
                icon: 'chatbubble-ellipses-outline',
                onPress: () => router.push(`/(manager)/dm/${driverId}` as never),
              }
            : undefined
        }
      />
    );
  }

  const pickAndUpload = async (source: 'camera' | 'gallery' | 'document') => {
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return;
        const r = await ImagePicker.launchCameraAsync({ quality: PICKER_QUALITY });
        if (r.canceled) return;
        sendDocs({ files: pickedPhotos(r.assets), prepare: () => compressPhotos(r.assets) });
      } else if (source === 'gallery') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return;
        const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: PICKER_QUALITY });
        if (r.canceled) return;
        sendDocs({ files: pickedPhotos(r.assets), prepare: () => compressPhotos(r.assets) });
      } else {
        const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: '*/*' });
        if (r.canceled) return;
        sendDocs({
          files: r.assets.map((a) => ({ uri: a.uri, name: readableFileName(a.name), mimeType: a.mimeType ?? 'application/octet-stream' })),
        });
      }
    } catch (e) {
      Alert.alert(t('documents.uploadFailed', 'Помилка завантаження'), uploadErrorText(e, t));
    }
  };

  const showAttachSheet = () => {
    Alert.alert(t('trip.attachSheet.title', 'Вкладення'), t('documents.uploadSheet.subtitle', 'Оберіть джерело'), [
      { text: t('documents.uploadSheet.camera', 'Камера'), onPress: () => pickAndUpload('camera') },
      { text: t('documents.uploadSheet.gallery', 'Галерея'), onPress: () => pickAndUpload('gallery') },
      { text: t('documents.uploadSheet.file', 'Файл'), onPress: () => pickAndUpload('document') },
      { text: t('common.cancel', 'Скасувати'), style: 'cancel' },
    ], { cancelable: true }); // Android: a tap outside closes it
  };

  const handleSend = () => {
    if (!isActiveParticipant) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    if (editing) {
      if (trimmed !== editing.original.trim()) void chat.editMessage(editing.id, trimmed);
      setEditing(null);
      setText('');
      return;
    }
    chat.sendMessage(trimmed, {
      replyToId: replyingTo?.targetType === 'msg' ? replyingTo.id : null,
      replyToDocumentId: replyingTo?.targetType === 'doc' ? replyingTo.id : null,
    });
    setText('');
    setReplyingTo(null);
    // Snap to the newest so the just-sent message isn't hidden under the composer.
    nearBottomRef.current = true;
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    setShowScrollDown(false);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Inverted list → newest sits at offset 0; "near bottom" = small offset.
    const nb = e.nativeEvent.contentOffset.y < 80;
    setShowScrollDown(e.nativeEvent.contentOffset.y > 200);
    if (nb !== nearBottomRef.current) nearBottomRef.current = nb;
    if (nb) chat.markReadNow();
  };

  const typing = [...chat.typers.values()];

  return (
    <View style={styles.root}>
      <ChatBackground variant="trip" />
      <TripHeader tripId={tripId} />
      {/* Рядок «Чат рейсу»: статус зʼєднання + папка документів */}
      <View style={[styles.chatLabel, { backgroundColor: c.muted, borderBottomColor: c.border }]}>
        <Ionicons name="chatbubble-ellipses-outline" size={13} color={c.mutedForeground} />
        <Text style={[styles.chatLabelText, { color: c.mutedForeground }]}>{t('trip.chatLabel', 'Чат рейсу')}</Text>
        <View style={[styles.chatDot, { backgroundColor: chat.connected ? '#10B981' : '#f87171' }]} />
        <Text style={[styles.chatLabelText, { color: chat.connected ? '#10B981' : '#f87171' }]}>
          {chat.connected ? t('trip.online', 'онлайн') : t('trip.connecting', 'зʼєднання…')}
        </Text>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => setDocsOpen(true)} hitSlop={6} style={({ pressed }) => [styles.folderBtn, { opacity: pressed ? 0.6 : 1 }]}>
          <Ionicons name="folder-outline" size={16} color={c.mutedForeground} />
          <Text style={[styles.chatLabelText, { color: c.mutedForeground }]}>{documents.filter((d) => !d.deletedAt && d.signedUrl).length}</Text>
        </Pressable>
      </View>

      {archiveSessions.length > 0 && (
        <Pressable onPress={() => setArchiveOpen(true)} style={[styles.archiveBanner, { backgroundColor: 'transparent', borderBottomColor: c.border }]}>
          <Ionicons name="time-outline" size={15} color={c.mutedForeground} />
          <Text style={{ flex: 1, color: c.mutedForeground, fontSize: 12 }} numberOfLines={1}>
            {t('chat.archive.banner', { defaultValue: 'Попередні чати: {{count}}', count: archiveSessions.length })}
          </Text>
          <Text style={{ color: c.primary, fontSize: 12, fontWeight: '600' }}>{t('chat.archive.view', 'Переглянути')}</Text>
        </Pressable>
      )}

      <View style={{ flex: 1 }}>
      {chat.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.primary} />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={data}
          // stableKey: a sent file keeps its key when swapped for the stored one.
          keyExtractor={(it) => `${it.kind}:${stableKey(it.data.id)}`}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={11}
          removeClippedSubviews
          inverted
          contentContainerStyle={{ paddingVertical: Spacing.sm }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScroll={onScroll}
          scrollEventThrottle={80}
          onEndReachedThreshold={0.3}
          onEndReached={() => {
            if (chat.hasMore && !chat.loadingOlder) void chat.loadOlder();
          }}
          ListFooterComponent={
            chat.loadingOlder ? (
              <View style={{ paddingVertical: Spacing.md }}>
                <ActivityIndicator size="small" color={c.mutedForeground} />
              </View>
            ) : undefined
          }
          // A far row isn't measured yet: jump near it, then retry.
          onScrollToIndexFailed={(info) => {
            listRef.current?.scrollToOffset({
              offset: info.averageItemLength * info.index,
              animated: false,
            });
            setTimeout(
              () =>
                listRef.current?.scrollToIndex({
                  index: info.index,
                  animated: true,
                  viewPosition: 0.5,
                }),
              120,
            );
          }}
          extraData={highlightId}
          renderItem={({ item }) => (
            <View
              style={
                item.data.id === highlightId ||
                (item.kind === 'album' && item.docs.some((d: DriverDocument) => d.id === highlightId))
                  ? { backgroundColor: c.primary + '26', borderRadius: Radius.md }
                  : undefined
              }
            >
            {item.kind === 'msg' ? (
              <MsgBubble
                msg={item.data}
                isOwn={item.data.senderId === myId}
                myId={myId}
                onLongPress={handleMsgLongPress}
                onOpenUser={setCardUserId}
                onReplyJump={onReplyJump}
                docLabel={docLabel}
              />
            ) : item.kind === 'album' ? (
              <AlbumBubble
                docs={item.docs}
                isOwn={item.data.uploadedBy === myId}
                myId={myId}
                onOpen={openDoc}
                onLongPress={handleDocLongPress}
              />
            ) : (
              <DocBubble
                doc={item.data}
                isOwn={item.data.uploadedBy === myId}
                myId={myId}
                onOpen={openDoc}
                onLongPress={handleDocLongPress}
              />
            )}
            </View>
          )}
        />
      )}
      {showScrollDown && (
        <Pressable
          onPress={() =>
            listRef.current?.scrollToOffset({ offset: 0, animated: true })
          }
          hitSlop={8}
          style={[
            styles.scrollDownBtn,
            { backgroundColor: c.card, borderColor: c.border },
          ]}
        >
          <Ionicons name="chevron-down" size={22} color={c.foreground} />
        </Pressable>
      )}
      </View>

      {typing.length > 0 && (
        <Text style={[styles.typing, { color: c.mutedForeground }]}>
          {t('chat.typing', { defaultValue: '{{name}} друкує…', name: typing[0] })}
        </Text>
      )}

      {replyingTo && !editing && <Banner kind="reply" target={replyingTo} onCancel={() => setReplyingTo(null)} />}
      {editing && (
        <Banner
          kind="edit"
          target={{ id: editing.id, targetType: 'msg', senderName: fullName(me) || null, content: editing.original, isDeleted: false }}
          onCancel={() => {
            setEditing(null);
            setText('');
          }}
        />
      )}

      {trip && me?.company?.isActive === false ? (
        <View style={[styles.inactiveBar, { paddingBottom: composerPad, borderTopColor: c.border }]}>
          <Ionicons name="lock-closed-outline" size={15} color={c.mutedForeground} />
          <Text style={{ color: c.mutedForeground, fontSize: 13, flex: 1 }}>
            {t('tripChat.companyDeactivated', 'На жаль, зараз ви не можете використовувати застосунок у повному обсязі')}
          </Text>
        </View>
      ) : trip && !isActiveParticipant ? (
        <View style={[styles.inactiveBar, { paddingBottom: composerPad, borderTopColor: c.border }]}>
          <Ionicons name="lock-closed-outline" size={15} color={c.mutedForeground} />
          <Text style={{ color: c.mutedForeground, fontSize: 13, flex: 1 }}>
            {t('tripChat.inactive', 'Ви більше не менеджер цього рейсу — чат лише для перегляду')}
          </Text>
        </View>
      ) : (
        // Transparent over the chat wallpaper (unlike the DM bar). The air
        // above the Android nav bar now comes from useComposerBottomPadding
        // (every composer gets it); iOS keeps the extra bit this screen had.
        <View
          style={[
            styles.composer,
            { paddingBottom: composerPad + (Platform.OS === 'ios' ? Spacing.sm : 0) },
          ]}
        >
          {voice.recording ? (
          <VoiceRecordingBar elapsedMs={voice.elapsedMs} />
        ) : voice.draft ? (
          <VoicePreviewBar draft={voice.draft} onDiscard={voice.discardDraft} />
        ) : (
        <>
          {!editing && (
            <>
              <Pressable onPress={showAttachSheet} hitSlop={6} style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.5 : 1 }]}>
                <Ionicons name="attach" size={24} color={c.mutedForeground} />
              </Pressable>
              <Pressable onPress={() => void pickAndUpload('camera')} hitSlop={6} style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.5 : 1 }]}>
                <Ionicons name="camera-outline" size={24} color={c.mutedForeground} />
              </Pressable>
            </>
          )}
          <Pressable onPress={() => { Keyboard.dismiss(); setEmojiOpen(true); }} hitSlop={6} style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.6 : 1 }]}>
            <Ionicons name="happy-outline" size={24} color={c.mutedForeground} />
          </Pressable>
          </>
        )}
          {/* Always mounted: unmounting it while the mic is held closed the keyboard,
              the composer jumped and the mic slid out from under the finger. */}
          <TextInput
            value={text}
            onChangeText={(v) => { setText(v); chat.notifyTyping(); }}
            onBlur={() => chat.notifyStopTyping()}
            placeholder={editing ? t('chat.editPlaceholder', 'Редагувати…') : t('chat.messagePlaceholder', 'Повідомлення…')}
            placeholderTextColor={c.mutedForeground}
            style={[styles.input, !text && styles.inputEmpty, { color: c.foreground, backgroundColor: c.muted },
            (voice.recording || voice.draft) && styles.inputHidden,
          ]}
            multiline
          />
        {/* One button for the whole hold: the composer changes around it. */}
        {voice.draft ? (
          <VoiceSendButton onPress={voice.sendDraft} />
        ) : !editing && !text.trim() ? (
          <VoiceMicButton
            onHoldStart={() => void voice.startHold()}
            onHoldEnd={voice.endHold}
            recording={voice.recording}
          />
        ) : (
        <Pressable onPress={handleSend} disabled={!text.trim()} style={({ pressed }) => [styles.sendBtn, { backgroundColor: c.primary, opacity: pressed ? 0.7 : text.trim() ? 1 : 0.4 }]}>
            <Ionicons name={editing ? 'checkmark' : 'send'} size={18} color={c.primaryForeground} />
          </Pressable>
        )}
        </View>
      )}

      <EmojiPickerSheet open={emojiOpen} onClose={() => setEmojiOpen(false)} onEmojiSelected={(e) => setText((prev) => prev + e.emoji)} />

      {tripId ? (
        <ChatArchiveModal visible={archiveOpen} onClose={() => setArchiveOpen(false)} tripId={tripId} myId={myId} />
      ) : null}

      <TripDocsSheet
        visible={docsOpen}
        onClose={() => setDocsOpen(false)}
        docs={documents}
        onOpen={openDoc}
        onUpload={showAttachSheet}
        uploading={uploadDocs.isPending}
      />

      {/* Tap a sender's name → mini profile card */}
      <UserCardSheet userId={cardUserId} onClose={() => setCardUserId(null)} />

      <MessageActionsSheet
        visible={!!sheetFor}
        onClose={() => setSheetFor(null)}
        actions={buildActions({
          msg: sheetFor,
          isOwn: sheetFor?.senderId === myId,
          onReply: (m) => { setReplyingTo({ id: m.id, targetType: 'msg', senderName: fullName(m.sender) || null, content: m.content, isDeleted: !!m.deletedAt }); setEditing(null); },
          onCopy: (m) => Clipboard.setStringAsync(m.content),
          onEdit: (m) => { setEditing({ id: m.id, original: m.content }); setText(m.content); setReplyingTo(null); },
          onDelete: (m) => chat.deleteMessage(m.id),
        })}
      />

      <MessageActionsSheet
        visible={!!docSheetFor}
        onClose={() => setDocSheetFor(null)}
        actions={{
          onReply: docSheetFor ? () => { const d = docSheetFor; setReplyingTo({ id: d.id, targetType: 'doc', senderName: fullName(d.uploader) || null, content: docLabel(d), isDeleted: false }); setEditing(null); } : undefined,
          onDelete: docSheetFor && docSheetFor.uploadedBy === myId ? () => chat.removeDocument(docSheetFor.id) : undefined,
        }}
      />

      {/* Full-screen photo gallery: swipe, pinch / double-tap zoom */}
      <PhotoGallery
        photos={galleryPhotos}
        startIndex={galleryIndex}
        onClose={() => setGalleryIndex(null)}
      />
    </View>
  );
}

function buildActions(opts: {
  msg: ChatMessage | null;
  isOwn: boolean;
  onReply: (m: ChatMessage) => void;
  onCopy: (m: ChatMessage) => void;
  onEdit: (m: ChatMessage) => void;
  onDelete: (m: ChatMessage) => void;
}): MessageActions {
  const m = opts.msg;
  if (!m) return { onCopy: () => {} };
  const isDeleted = !!m.deletedAt;
  const canEdit = opts.isOwn && !isDeleted && Date.now() - new Date(m.createdAt).getTime() < EDIT_WINDOW_MS;
  return {
    onCopy: () => opts.onCopy(m),
    onReply: isDeleted ? undefined : () => opts.onReply(m),
    onEdit: canEdit ? () => opts.onEdit(m) : undefined,
    onDelete: opts.isOwn && !isDeleted ? () => opts.onDelete(m) : undefined,
  };
}

function Banner({ kind, target, onCancel }: { kind: 'reply' | 'edit'; target: ReplyTarget; onCancel: () => void }) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <View style={[styles.banner, { backgroundColor: c.card, borderTopColor: c.border }]}>
      <View style={[styles.bannerQuote, { borderLeftColor: c.primary, backgroundColor: `${c.primary}14` }]}>
        <View style={styles.bannerTitleRow}>
          <Ionicons name={kind === 'edit' ? 'create-outline' : 'arrow-undo-outline'} size={12} color={c.primary} />
          <Text style={[styles.bannerTitle, { color: c.primary }]}>
            {kind === 'edit' ? t('chat.editingMessage', 'Редагування') : t('chat.replyTo', { defaultValue: 'Відповідь {{name}}', name: target.senderName ?? t('chat.unknownSender', 'невідомо') })}
          </Text>
        </View>
        <Text style={[styles.bannerPreview, { color: c.mutedForeground }]} numberOfLines={1}>
          {target.isDeleted ? t('common.messageDeleted', 'Повідомлення видалено') : target.content}
        </Text>
      </View>
      <Pressable onPress={onCancel} hitSlop={6} style={{ padding: 4 }}>
        <Ionicons name="close" size={18} color={c.mutedForeground} />
      </Pressable>
    </View>
  );
}

const MsgBubble = memo(function MsgBubble({ msg, isOwn, myId, onLongPress, onOpenUser, onReplyJump, docLabel }: { msg: ChatMessage; isOwn: boolean; myId: string; onLongPress: (m: ChatMessage) => void; onOpenUser: (userId: string) => void; onReplyJump: (targetId: string) => void; docLabel: (d: { fileName: string; batchId?: string | null; fileType?: string }) => string }) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const isDeleted = !!msg.deletedAt;
  const time = formatTime(msg.createdAt, { hour: '2-digit', minute: '2-digit' });

  if (msg.isSystem) {
    return (
      <View style={styles.systemRow}>
        <Text style={[styles.systemText, { color: c.mutedForeground }]}>{systemMessageText(msg.content, t)}</Text>
      </View>
    );
  }

  const senderName = fullName(msg.sender) || msg.sender?.role || '';
  const sidekick = isDeleted ? null : (
    <MessageReactionsCluster type="TRIP" targetId={msg.id} reactions={msg.reactions ?? []} currentUserId={myId} />
  );

  return (
    <View style={[styles.outerCol, isOwn && styles.outerColOwn]}>
      {!isOwn && !isDeleted && (
        <Pressable onPress={() => msg.sender?.id && onOpenUser(msg.sender.id)} hitSlop={4}>
          <Text style={[styles.senderName, { color: c.primary }]} numberOfLines={1}>{senderName}</Text>
        </Pressable>
      )}
      <View style={styles.bubbleRow}>
        {isOwn && sidekick}
        <Pressable
          onLongPress={() => onLongPress(msg)}
          delayLongPress={400}
          style={[styles.bubble, isDeleted ? styles.bubbleDeleted : isOwn ? { backgroundColor: c.primary } : { backgroundColor: c.muted }]}
        >
          {!isDeleted && msg.replyTo && (
            <MessageQuote senderName={fullName(msg.replyTo.sender)} content={msg.replyTo.content} isDeleted={!!msg.replyTo.deletedAt} onPress={() => onReplyJump(msg.replyTo!.id)} variant={isOwn ? 'onPrimary' : 'default'} />
          )}
          {!isDeleted && msg.replyToDocument && (
            <MessageQuote kind="doc" senderName={fullName(msg.replyToDocument.uploader)} fileName={docLabel(msg.replyToDocument)} content="" isDeleted={!!msg.replyToDocument.deletedAt} onPress={() => onReplyJump(msg.replyToDocument!.id)} variant={isOwn ? 'onPrimary' : 'default'} />
          )}
          <LinkedText style={[styles.bubbleText, { color: isDeleted ? c.mutedForeground : isOwn ? c.primaryForeground : c.foreground, fontStyle: isDeleted ? 'italic' : 'normal', fontSize: isDeleted ? 12 : 14 }]}
          text={isDeleted ? t('common.messageDeleted', 'Повідомлення видалено') : msg.content}
          onPrimary={isOwn}
          onLongPress={() => onLongPress(msg)}
        />
        </Pressable>
        {!isOwn && sidekick}
      </View>
      <View style={[styles.meta, isOwn && styles.metaOwn]}>
        {msg.editedAt && !isDeleted && <Text style={[styles.metaText, { color: c.mutedForeground, fontStyle: 'italic' }]}>{t('chat.editedShort', 'ред.')}</Text>}
        <Text style={[styles.metaText, { color: c.mutedForeground }]}>{time}</Text>
        {isOwn && !isDeleted && <OutboxMark msg={msg} />}
        {isOwn && !isDeleted && !msg.pending && !msg.failed && <Text style={[styles.metaText, { color: msg.isRead ? c.primary : c.mutedForeground }]}>{msg.isRead ? '✓✓' : '✓'}</Text>}
      </View>
    </View>
  );
});

const DocBubble = memo(function DocBubble({ doc, isOwn, myId, onOpen, onLongPress }: { doc: DriverDocument; isOwn: boolean; myId: string; onOpen: (d: DriverDocument) => void; onLongPress: (d: DriverDocument) => void }) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  // Deleted (or gone from storage — then signedUrl is ""): a plain
  // "File deleted" label, like the DM / group chats and the web.
  if (doc.deletedAt || !doc.signedUrl) {
    return (
      <View style={[styles.outerCol, isOwn && styles.outerColOwn]}>
        <View style={[styles.bubble, styles.bubbleDeleted]}>
          <Text style={[styles.bubbleText, { color: c.mutedForeground, fontStyle: 'italic', fontSize: 12 }]}>
            {t('common.fileDeleted', 'Файл видалено')}
          </Text>
        </View>
      </View>
    );
  }
  const isPhoto = doc.fileType === 'PHOTO';
  const isAudio = doc.fileType === 'AUDIO';
  const time = formatTime(doc.createdAt, { hour: '2-digit', minute: '2-digit' });
  const senderName = fullName(doc.uploader) || doc.uploader?.role || '';
  // Still on its way from this phone (lib/upload-outbox): no actions yet.
  const pending = isPendingDoc(doc);
  const sidekick = pending ? null : (
    <MessageReactionsCluster type="TRIP_DOC" targetId={doc.id} reactions={doc.reactions ?? []} currentUserId={myId} />
  );

  return (
    <View style={[styles.outerCol, isOwn && styles.outerColOwn]}>
      {!isOwn && <Text style={[styles.senderName, { color: c.primary }]} numberOfLines={1}>{senderName}</Text>}
      <View style={[styles.bubbleRow, styles.bubbleRowDoc]}>
        {isOwn && sidekick}
        <Pressable onPress={isAudio || pending ? undefined : () => onOpen(doc)} onLongPress={pending ? undefined : () => onLongPress(doc)} delayLongPress={400} style={[styles.docBubble, { backgroundColor: isOwn ? c.primary : c.muted }]}>
          {isAudio ? (
            <VoiceMessagePlayer uri={doc.signedUrl} durationMs={doc.durationMs} waveform={doc.waveform} isOwn={isOwn} />
          ) : isPhoto ? (
            <DocThumb doc={doc} style={styles.docThumb} />
          ) : (
            <View style={styles.docFileRow}>
              <Ionicons name="document-text" size={22} color={isOwn ? c.primaryForeground : c.foreground} />
              <Text style={[styles.docFileName, { color: isOwn ? c.primaryForeground : c.foreground }]} numberOfLines={2}>{doc.fileName}</Text>
            </View>
          )}
          <UploadOverlay doc={doc} />
        </Pressable>
        {!isOwn && sidekick}
      </View>
      <View style={[styles.meta, isOwn && styles.metaOwn]}>
        <Text style={[styles.metaText, { color: c.mutedForeground }]}>{time}</Text>
        {isOwn && pending && <Ionicons name="time-outline" size={12} color={c.mutedForeground} />}
        {isOwn && !pending && (
          <Text style={[styles.metaText, { color: doc.isRead ? c.primary : c.mutedForeground }]}>
            {doc.isRead ? '✓✓' : '✓'}
          </Text>
        )}
      </View>
    </View>
  );
});

/**
 * Several files sent in one message: photo grid (+N), the other files under
 * it, the caption once. Reactions belong to the first file; long press opens
 * the album's actions (reply, delete the whole album). Tapping a photo opens
 * the gallery at it.
 */
const AlbumBubble = memo(function AlbumBubble({ docs, isOwn, myId, onOpen, onLongPress }: { docs: DriverDocument[]; isOwn: boolean; myId: string; onOpen: (d: DriverDocument) => void; onLongPress: (d: DriverDocument) => void }) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const lead = docs[0];
  // Files can also be deleted one by one from the Documents tab.
  const live = docs.filter((d) => !d.deletedAt && d.signedUrl);
  const photos = live.filter((d) => d.fileType === 'PHOTO');
  const files = live.filter((d) => d.fileType !== 'PHOTO');
  const caption = lead.caption?.trim();
  const time = formatTime(lead.createdAt, { hour: '2-digit', minute: '2-digit' });
  const senderName = fullName(lead.uploader) || lead.uploader?.role || '';
  const fg = isOwn ? c.primaryForeground : c.foreground;
  // Still on its way from this phone (lib/upload-outbox): no actions yet.
  const pending = isPendingDoc(lead);
  const press = pending ? () => {} : () => onLongPress(lead);
  const sidekick = live.length === 0 || pending ? null : (
    <MessageReactionsCluster type="TRIP_DOC" targetId={lead.id} reactions={lead.reactions ?? []} currentUserId={myId} />
  );

  return (
    <View style={[styles.outerCol, isOwn && styles.outerColOwn]}>
      {!isOwn && <Text style={[styles.senderName, { color: c.primary }]} numberOfLines={1}>{senderName}</Text>}
      <View style={[styles.bubbleRow, styles.bubbleRowDoc]}>
        {isOwn && sidekick}
        <View style={[styles.albumBubble, { backgroundColor: isOwn ? c.primary : c.muted }]}>
          {live.length === 0 ? (
            <Pressable onLongPress={press} delayLongPress={400}>
              <Text style={[styles.albumDeleted, { color: c.mutedForeground }]}>{t('common.fileDeleted', 'Файл видалено')}</Text>
            </Pressable>
          ) : (
            <>
              <AlbumGrid
                photos={photos.map((p) => ({ id: p.id, source: docThumbSource(p) }))}
                onOpen={(id) => {
                  if (pending) return;
                  const p = photos.find((x) => x.id === id);
                  if (p) onOpen(p);
                }}
                onLongPress={press}
              />
              {files.map((d) => (
                <Pressable key={d.id} onPress={pending ? undefined : () => onOpen(d)} onLongPress={press} delayLongPress={400} style={styles.docFileRow}>
                  <Ionicons name="document-text" size={22} color={fg} />
                  <Text style={[styles.docFileName, { color: fg }]} numberOfLines={2}>{d.fileName}</Text>
                </Pressable>
              ))}
              {!!caption && (
                <Pressable onLongPress={press} delayLongPress={400}>
                  <LinkedText style={[styles.albumCaption, { color: fg }]} text={caption} onPrimary={isOwn} onLongPress={press} />
                </Pressable>
              )}
            </>
          )}
          <UploadOverlay doc={lead} />
        </View>
        {!isOwn && sidekick}
      </View>
      <View style={[styles.meta, isOwn && styles.metaOwn]}>
        <Text style={[styles.metaText, { color: c.mutedForeground }]}>{time}</Text>
      </View>
    </View>
  );
});

type DocTab = 'ALL' | 'PHOTO' | 'DOCUMENT' | 'AUDIO';

function TripDocsSheet({
  visible,
  onClose,
  docs,
  onOpen,
  onUpload,
  uploading,
}: {
  visible: boolean;
  onClose: () => void;
  docs: DriverDocument[];
  onOpen: (d: DriverDocument) => void;
  onUpload: () => void;
  uploading: boolean;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<DocTab>('ALL');
  // Deleted files (incl. ones gone from storage) can't be opened — hide them.
  const live = docs.filter((d) => !d.deletedAt && d.signedUrl);
  const photos = live.filter((d) => d.fileType === 'PHOTO');
  const files = live.filter((d) => d.fileType === 'DOCUMENT');
  // Voice messages of the trip chat — they play right in the list.
  const audios = live.filter((d) => d.fileType === 'AUDIO');
  const filtered =
    tab === 'ALL' ? live : tab === 'PHOTO' ? photos : tab === 'AUDIO' ? audios : files;
  const tabs: { key: DocTab; label: string; count: number }[] = [
    { key: 'ALL', label: t('documents.tabs.all', 'Усі'), count: live.length },
    { key: 'PHOTO', label: t('documents.tabs.photos', 'Фото'), count: photos.length },
    { key: 'DOCUMENT', label: t('documents.tabs.files', 'Файли'), count: files.length },
    { key: 'AUDIO', label: t('documents.tabs.audio', 'Аудіо'), count: audios.length },
  ];
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <View style={[styles.docsHeader, { backgroundColor: c.card, borderBottomColor: c.border, paddingTop: insets.top + Spacing.sm }]}>
          <Pressable onPress={onClose} hitSlop={8} style={{ padding: 4 }}>
            <Ionicons name="close" size={24} color={c.foreground} />
          </Pressable>
          <Text style={[styles.docsTitle, { color: c.foreground }]}>{t('trip.docsTitle', 'Документи рейсу')}</Text>
          <Pressable onPress={onUpload} disabled={uploading} hitSlop={8} style={({ pressed }) => [styles.docsUpload, { backgroundColor: c.primary, opacity: pressed || uploading ? 0.85 : 1 }]}>
            {uploading ? <ActivityIndicator size="small" color={c.primaryForeground} /> : <Ionicons name="add" size={20} color={c.primaryForeground} />}
          </Pressable>
        </View>
        <View style={styles.docsTabs}>
          {tabs.map((tb) => (
            <Pressable key={tb.key} onPress={() => setTab(tb.key)} style={[styles.docsTab, { backgroundColor: tab === tb.key ? c.muted : 'transparent' }]}>
              <Text style={{ fontSize: 13, fontWeight: tab === tb.key ? '700' : '500', color: tab === tb.key ? c.foreground : c.mutedForeground }}>
                {`${tb.label} ${tb.count}`}
              </Text>
            </Pressable>
          ))}
        </View>
        {filtered.length === 0 ? (
          <View style={styles.center}>
            <Ionicons name="folder-open-outline" size={34} color={c.mutedForeground} style={{ opacity: 0.4, marginBottom: Spacing.sm }} />
            <Text style={{ color: c.mutedForeground }}>{t('documents.empty', 'Документів немає')}</Text>
          </View>
        ) : (
          <InsetFlatList
            data={filtered}
            keyExtractor={(d) => d.id}
            contentContainerStyle={{ padding: Spacing.md, gap: Spacing.sm }}
            renderItem={({ item }) => item.fileType === 'AUDIO' ? (
              <AudioDocRow doc={item} />
            ) : (
              <Pressable onPress={() => onOpen(item)} style={[styles.docItem, { borderColor: c.border }]}>
                {item.fileType === 'PHOTO' ? (
                  <DocThumb doc={item} style={styles.docSheetThumb} />
                ) : (
                  <View style={[styles.docSheetThumb, styles.docSheetThumbFile, { backgroundColor: c.muted }]}>
                    <Ionicons name="document-text-outline" size={22} color={c.mutedForeground} />
                  </View>
                )}
                <Text style={{ flex: 1, fontSize: 14, color: c.foreground }} numberOfLines={2}>{item.fileName}</Text>
                <Ionicons name="open-outline" size={18} color={c.mutedForeground} />
              </Pressable>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chatLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.md, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  chatLabelText: { fontSize: 12, fontWeight: '600' },
  chatDot: { width: 7, height: 7, borderRadius: 4, marginLeft: 4 },
  folderBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2 },
  docsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  docsTitle: { fontSize: 16, fontWeight: '700' },
  docsUpload: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  docsTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  docsTab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.md },
  docItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: Spacing.sm },
  docSheetThumb: { width: 44, height: 44, borderRadius: 8 },
  docSheetThumbFile: { alignItems: 'center', justifyContent: 'center' },
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollDownBtn: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  typing: { fontSize: 11, paddingHorizontal: Spacing.md, paddingBottom: 2 },
  outerCol: { paddingHorizontal: Spacing.md, paddingVertical: 3, maxWidth: '92%', alignSelf: 'flex-start' },
  outerColOwn: { alignSelf: 'flex-end' },
  senderName: { fontSize: 11, fontWeight: '700', marginBottom: 2, marginLeft: 4 },
  bubbleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  // Attachments vary in height; pin the reaction to the bottom edge so the gap
  // reads the same for tall photos and short file cards.
  bubbleRowDoc: { alignItems: 'flex-end' },
  // flexShrink: shrink next to the reaction trigger — maxWidth '100%' alone lets
  // a long message push the row past the screen edge.
  bubble: { flexShrink: 1, borderRadius: Radius.lg, paddingHorizontal: 12, paddingVertical: 8, maxWidth: '100%' },
  bubbleDeleted: { backgroundColor: 'rgba(128,128,128,0.15)', paddingHorizontal: 10, paddingVertical: 4 },
  bubbleText: { lineHeight: 18 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, marginTop: 2 },
  metaOwn: { flexDirection: 'row-reverse' },
  metaText: { fontSize: 10 },
  systemRow: { alignItems: 'center', paddingVertical: 4, paddingHorizontal: Spacing.lg },
  systemText: { fontSize: 11, textAlign: 'center' },
  docBubble: { borderRadius: Radius.lg, padding: 4, maxWidth: '100%', overflow: 'hidden' },
  docThumb: { width: 200, height: 200, borderRadius: Radius.md },
  docFileRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: 8, paddingVertical: 8, maxWidth: 240 },
  // flexShrink, not flex: 1 — in a content-sized bubble flex: 1 squeezed the
  // name to zero width on Android (file cards showed no name).
  docFileName: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  albumBubble: { borderRadius: Radius.lg, overflow: 'hidden', width: 240 },
  albumCaption: { fontSize: 14, lineHeight: 18, paddingHorizontal: 10, paddingVertical: 8 },
  albumDeleted: { fontSize: 12, fontStyle: 'italic', paddingHorizontal: 10, paddingVertical: 4 },
  banner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, gap: Spacing.sm },
  bannerQuote: { flex: 1, borderLeftWidth: 2, paddingLeft: Spacing.sm, paddingVertical: 2, borderRadius: Radius.sm },
  bannerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  bannerTitle: { fontSize: 11, fontWeight: '600' },
  bannerPreview: { fontSize: 11, marginTop: 1 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: Spacing.sm, paddingTop: Spacing.sm, gap: Spacing.sm },
  inactiveBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingTop: Spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  archiveBanner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  // Android keeps a multiline input at its grown height after the text is
  // cleared; an empty composer is pinned back to one line.
  inputEmpty: { height: 38 },
  inputHidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  input: { flex: 1, minHeight: 38, maxHeight: 120, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 8, fontSize: 15 },
  sendBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  viewerBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  viewerImage: { width: '100%', height: '100%' },
  viewerClose: { position: 'absolute', right: Spacing.lg },
});
