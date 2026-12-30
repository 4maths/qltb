import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError, readNotification, type AppNotification } from '../../api/client';
import { colors } from '../../components/theme';
import { Button, Loading, MessageScreen, Screen } from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { MESSAGES } from '../../lib/messages';
import { useSession } from '../../lib/session';
import { useUnread } from '../../lib/unread';

export default function NotificationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const { refresh } = useUnread();
  const [item, setItem] = useState<AppNotification | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const token = session?.token;

  useEffect(() => {
    if (!token) return;
    let active = true;
    setFailure(null);
    readNotification(token, id).then(
      (found) => {
        if (active) setItem(found);
        void refresh();
      },
      (error) => active && setFailure(error instanceof ApiError ? error : new ApiError(0, MESSAGES.server)),
    );
    return () => { active = false; };
  }, [token, id, attempt, refresh]);

  if (session === null || failure?.status === 401) {
    return (
      <MessageScreen title="Cần đăng nhập" message={failure ? MESSAGES.sessionExpired : 'Đăng nhập bằng số điện thoại để xem thông báo.'}>
        <Button label="Đăng nhập" onPress={() => router.push('/login')} />
      </MessageScreen>
    );
  }
  if (failure) {
    return (
      <MessageScreen title="Chưa mở được thông báo" message={failure.message}>
        {failure.status !== 404 && <Button label="Thử lại" onPress={() => setAttempt((value) => value + 1)} />}
      </MessageScreen>
    );
  }
  if (!item) return <Loading label="Đang mở thông báo…" />;

  const working = item.equipment.status === 'HOAT_DONG';
  return (
    <Screen>
      <Text style={styles.title} accessibilityRole="header">{item.content}</Text>
      <Text style={styles.time}>{formatDateTime(new Date(item.createdAt))}</Text>
      <View style={styles.card}>
        <Text style={styles.name}>{item.equipment.name}</Text>
        <Text style={styles.line}>Đơn vị: {item.equipment.departmentName}</Text>
        <Text style={styles.line}>Vị trí: {item.equipment.location}</Text>
        <Text style={[styles.status, { color: working ? colors.green : colors.red }]}>
          Tình trạng hiện nay: {working ? 'Hoạt động' : 'Có sự cố'}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, lineHeight: 30, fontWeight: '700', color: colors.text },
  time: { fontSize: 15, lineHeight: 22, color: colors.muted },
  card: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 10, padding: 16, gap: 6 },
  name: { fontSize: 18, lineHeight: 26, fontWeight: '700', color: colors.text },
  line: { fontSize: 16, lineHeight: 23, color: colors.text },
  status: { fontSize: 16, lineHeight: 23, fontWeight: '700' },
});
