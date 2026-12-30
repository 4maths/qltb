import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../components/theme';
import { Button, ErrorText, Loading, MessageScreen, Screen } from '../components/ui';
import { useSession } from '../lib/session';

export default function AccountScreen() {
  const router = useRouter();
  const { session, signOut } = useSession();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  if (session === undefined) return <Loading label="Đang mở tài khoản…" />;
  if (!session) {
    return (
      <MessageScreen title="Bạn chưa đăng nhập" message="Xem thiết bị không cần đăng nhập. Báo hỏng cần đăng nhập bằng số điện thoại.">
        <Button label="Đăng nhập" onPress={() => router.push('/login')} />
      </MessageScreen>
    );
  }
  return (
    <Screen>
      <View style={styles.card}>
        <Text style={styles.label}>Họ và tên</Text>
        <Text style={styles.name}>{session.fullName}</Text>
      </View>
      {failed && <ErrorText>Chưa đăng xuất được. Vui lòng thử lại.</ErrorText>}
      <Button
        label={busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
        disabled={busy}
        kind="secondary"
        onPress={() => {
          setFailed(false);
          setBusy(true);
          signOut().catch(() => setFailed(true)).finally(() => setBusy(false));
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 10, padding: 16, gap: 4 },
  label: { fontSize: 15, lineHeight: 21, color: colors.muted },
  name: { fontSize: 20, lineHeight: 28, fontWeight: '700', color: colors.text },
});
