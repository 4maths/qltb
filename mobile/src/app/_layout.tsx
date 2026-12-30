import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../components/theme';
import { SessionProvider } from '../lib/session';
import { watchPush } from '../lib/pushDevice';
import { UnreadProvider, useUnread } from '../lib/unread';

// Mở app bằng đường dẫn trong mã QR thì vẫn có màn hình quét ở phía dưới để quay lại.
export const unstable_settings = { initialRouteName: 'index' };

function HeaderButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={styles.headerButton} onPress={onPress}>
      <Text style={styles.headerText}>{label}</Text>
    </Pressable>
  );
}

function NotificationButton() {
  const router = useRouter();
  const { count } = useUnread();
  return <HeaderButton label={count ? `Thông báo (${count})` : 'Thông báo'} onPress={() => router.push('/notifications')} />;
}

function AccountButton() {
  const router = useRouter();
  return <HeaderButton label="Tài khoản" onPress={() => router.push('/account')} />;
}

/** Bấm thông báo đẩy thì mở nội dung; nhận thông báo khi đang mở app thì cập nhật số chưa đọc. */
function PushListener() {
  const router = useRouter();
  const { refresh } = useUnread();
  useEffect(() => watchPush({
    onOpen: (id) => router.push({ pathname: '/notification/[id]', params: { id } }),
    onReceive: () => void refresh(),
  }), [router, refresh]);
  return null;
}

export default function RootLayout() {
  return (
    <SessionProvider><UnreadProvider>
      <StatusBar style="light" />
      <PushListener />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.primary },
          headerTintColor: colors.white,
          headerTitleStyle: { fontWeight: '700' },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Screen name="index" options={{
          title: 'Quét mã', headerTitleAlign: 'center',
          headerLeft: () => <NotificationButton />, headerRight: () => <AccountButton />,
        }} />
        <Stack.Screen name="qr/[uuid]" options={{ title: 'Thiết bị' }} />
        <Stack.Screen name="login" options={{ title: 'Đăng nhập' }} />
        <Stack.Screen name="report/[uuid]" options={{ title: 'Báo hỏng thiết bị' }} />
        <Stack.Screen name="notifications" options={{ title: 'Thông báo' }} />
        <Stack.Screen name="notification/[id]" options={{ title: 'Chi tiết thông báo' }} />
        <Stack.Screen name="account" options={{ title: 'Tài khoản' }} />
        <Stack.Screen name="+not-found" options={{ title: 'Không tìm thấy' }} />
      </Stack>
    </UnreadProvider></SessionProvider>
  );
}

const styles = StyleSheet.create({
  headerButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  headerText: { color: colors.white, fontSize: 16, fontWeight: '600' },
});
