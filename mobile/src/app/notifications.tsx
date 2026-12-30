import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, getNotifications, type AppNotification } from '../api/client';
import { colors } from '../components/theme';
import { Button, ErrorText, Loading, MessageScreen } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { MESSAGES } from '../lib/messages';
import { useSession } from '../lib/session';
import { useUnread } from '../lib/unread';

export default function NotificationsScreen() {
  const router = useRouter();
  const { session } = useSession();
  if (session === undefined) return <Loading label="Đang tải thông báo…" />;
  if (!session) {
    return (
      <MessageScreen title="Bạn chưa đăng nhập" message="Đăng nhập bằng số điện thoại để nhận thông báo khi máy dùng lại được.">
        <Button label="Đăng nhập" onPress={() => router.push('/login')} />
      </MessageScreen>
    );
  }
  return <NotificationList key={session.token} token={session.token} />;
}

function NotificationList({ token }: { token: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { count, newestId, setCount } = useUnread();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<ApiError | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextPage = useRef(1);
  // Chỉ nhận kết quả của lần tải mới nhất.
  const latest = useRef(0);

  const load = useCallback(async (page: number) => {
    const request = latest.current += 1;
    setError(null);
    try {
      const data = await getNotifications(token, page);
      if (request !== latest.current) return;
      nextPage.current = page + 1;
      setTotal(data.total);
      setCount(data.unreadCount);
      setItems((current) => {
        if (page === 1 || !current) return data.items;
        // Có thông báo mới chen vào đầu danh sách thì trang sau lặp lại vài dòng.
        const known = new Set(current.map((item) => item.id));
        return [...current, ...data.items.filter((item) => !known.has(item.id))];
      });
    } catch (cause) {
      if (request === latest.current) setError(cause instanceof ApiError ? cause : new ApiError(0, MESSAGES.server));
    } finally {
      if (request === latest.current) {
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [token, setCount]);

  useEffect(() => {
    void load(1);
    return () => { latest.current += 1; };
  }, [load]);

  // Có thông báo mới trong lúc đang mở màn hình thì tự hiện, không phải kéo để làm mới.
  const shownId = items?.[0]?.id ?? null;
  const shown = useRef(shownId);
  shown.current = shownId;
  const ready = items !== null;
  useEffect(() => {
    if (ready && newestId !== null && newestId > (shown.current ?? 0)) void load(1);
  }, [newestId, ready, load]);

  function refresh() {
    setRefreshing(true);
    void load(1);
  }

  function loadMore() {
    if (!items || loadingMore || refreshing || error || items.length >= total) return;
    setLoadingMore(true);
    void load(nextPage.current);
  }

  function open(item: AppNotification) {
    // Màn hình chi tiết báo cho máy chủ; ở đây đổi ngay để khi quay lại đã thấy là đã đọc.
    if (!item.readAt) {
      const readAt = new Date().toISOString();
      setItems((current) => current?.map((other) => (other.id === item.id ? { ...other, readAt } : other)) ?? null);
      setCount(Math.max(0, count - 1));
    }
    router.push({ pathname: '/notification/[id]', params: { id: String(item.id) } });
  }

  if (error?.status === 401) {
    return (
      <MessageScreen title="Cần đăng nhập lại" message={MESSAGES.sessionExpired}>
        <Button label="Đăng nhập lại" onPress={() => router.push('/login')} />
      </MessageScreen>
    );
  }
  if (!items) {
    if (!error) return <Loading label="Đang tải thông báo…" />;
    return (
      <MessageScreen title="Chưa tải được thông báo" message={error.message}>
        <Button label="Thử lại" onPress={() => void load(1)} />
      </MessageScreen>
    );
  }

  return (
    <FlatList
      testID="notification-list"
      style={styles.list}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 20 }]}
      data={items}
      keyExtractor={(item) => String(item.id)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primary]} tintColor={colors.primary} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={(
        <View style={styles.header}>
          {total > 0 && <Text style={styles.count}>{count ? `${count} thông báo chưa đọc` : 'Đã đọc hết thông báo'}</Text>}
          {error && (
            <>
              <ErrorText>{error.message}</ErrorText>
              <Button kind="secondary" label="Thử lại" onPress={refresh} />
            </>
          )}
        </View>
      )}
      ListEmptyComponent={(
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Chưa có thông báo nào. Bạn sẽ nhận được thông báo ở đây khi máy đã báo hỏng dùng lại được.</Text>
        </View>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.more} /> : undefined}
      renderItem={({ item }) => {
        const unread = !item.readAt;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${unread ? 'Chưa đọc. ' : ''}${item.content}`}
            onPress={() => open(item)}
            style={({ pressed }) => [styles.item, unread && styles.itemUnread, pressed && styles.pressed]}
          >
            <Text style={[styles.itemText, unread && styles.bold]}>{item.content}</Text>
            <Text style={[styles.itemTime, unread && styles.bold]}>{formatDateTime(new Date(item.createdAt))}</Text>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.white },
  content: { flexGrow: 1, padding: 16, gap: 10 },
  header: { gap: 10 },
  count: { fontSize: 15, lineHeight: 22, color: colors.muted },
  empty: { flexGrow: 1, justifyContent: 'center', padding: 16 },
  emptyText: { fontSize: 16, lineHeight: 24, color: colors.muted, textAlign: 'center' },
  more: { marginVertical: 12 },
  item: { minHeight: 64, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 14, gap: 4, backgroundColor: colors.white },
  itemUnread: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  pressed: { opacity: 0.6 },
  itemText: { fontSize: 16, lineHeight: 23, color: colors.text },
  itemTime: { fontSize: 14, lineHeight: 20, color: colors.muted },
  bold: { fontWeight: '700' },
});
