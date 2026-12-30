import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError, getPublicEquipment, type PublicEquipment } from '../../api/client';
import { colors } from '../../components/theme';
import { Button, Loading, MessageScreen, Screen } from '../../components/ui';
import { MESSAGES } from '../../lib/messages';
import { isQrUuid } from '../../lib/qr';

type State =
  | { kind: 'loading' }
  | { kind: 'loaded'; uuid: string; equipment: PublicEquipment }
  | { kind: 'invalid' }
  | { kind: 'failed'; message: string };

export default function EquipmentScreen() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // Chạy lại mỗi khi quay về màn hình này, để tình trạng luôn mới (ví dụ vừa gửi phiếu xong).
  useFocusEffect(useCallback(() => {
    if (!isQrUuid(uuid)) {
      setState({ kind: 'invalid' });
      return;
    }
    let active = true;
    setState((current) => (current.kind === 'loaded' && current.uuid === uuid ? current : { kind: 'loading' }));
    getPublicEquipment(uuid).then(
      (equipment) => active && setState({ kind: 'loaded', uuid, equipment }),
      (error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 404) setState({ kind: 'invalid' });
        else setState({ kind: 'failed', message: error instanceof ApiError ? error.message : MESSAGES.server });
      },
    );
    return () => { active = false; };
  // attempt đổi khi người dùng bấm Thử lại.
  }, [uuid, attempt]));

  const scanOther = () => router.dismissTo('/');

  if (state.kind === 'loading') return <Loading label="Đang tìm thiết bị…" />;
  if (state.kind === 'invalid') {
    return (
      <MessageScreen title="Không tìm thấy thiết bị" message={MESSAGES.qrInvalid}>
        <Button label="Quét mã khác" onPress={scanOther} />
      </MessageScreen>
    );
  }
  if (state.kind === 'failed') {
    return (
      <MessageScreen title="Chưa xem được thiết bị" message={state.message}>
        <Button label="Thử lại" onPress={() => setAttempt((value) => value + 1)} />
        <Button label="Quét mã khác" kind="secondary" onPress={scanOther} />
      </MessageScreen>
    );
  }

  const { equipment } = state;
  const working = equipment.status === 'HOAT_DONG';
  return (
    <Screen>
      <View style={styles.card}>
        <Text style={styles.name} accessibilityRole="header">{equipment.name}</Text>
        <Text style={styles.line}>Đơn vị: {equipment.departmentName}</Text>
        <Text style={styles.line}>Vị trí: {equipment.location}</Text>
      </View>
      <View style={[styles.status, working ? styles.statusGreen : styles.statusRed]}>
        <Text style={[styles.statusText, { color: working ? colors.green : colors.red }]}>
          Tình trạng: {working ? 'Hoạt động' : 'Có sự cố'}
        </Text>
      </View>
      {!working && (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Máy này đang có sự cố. Nếu lỗi đã được báo thì không cần báo lại, app sẽ thông báo khi máy dùng lại được.
          </Text>
          <Text style={styles.noticeSmall}>Thông báo gửi cho người dùng chung máy này</Text>
        </View>
      )}
      <Text style={styles.hint}>Xem không cần đăng nhập. Báo hỏng cần đăng nhập bằng số điện thoại.</Text>
      <View style={styles.spacer} />
      <Button
        label="Báo hỏng thiết bị này"
        onPress={() => router.push({ pathname: '/report/[uuid]', params: { uuid } })}
      />
      <Button label="Quét mã khác" kind="secondary" onPress={scanOther} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft, borderRadius: 10, padding: 16, gap: 6 },
  name: { fontSize: 20, lineHeight: 28, fontWeight: '700', color: colors.text },
  line: { fontSize: 17, lineHeight: 25, color: colors.text },
  status: { borderWidth: 1.5, borderRadius: 10, padding: 14, alignItems: 'center' },
  statusGreen: { borderColor: colors.green, backgroundColor: colors.greenSoft },
  statusRed: { borderColor: colors.red, backgroundColor: colors.redSoft },
  statusText: { fontSize: 18, lineHeight: 26, fontWeight: '700' },
  notice: { backgroundColor: colors.amberSoft, borderRadius: 10, padding: 14, gap: 6 },
  noticeText: { fontSize: 16, lineHeight: 24, color: colors.amber },
  noticeSmall: { fontSize: 14, lineHeight: 20, color: colors.amber },
  hint: { fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  spacer: { flexGrow: 1 },
});
