import { CameraView, useCameraPermissions } from 'expo-camera';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../components/theme';
import { Button, Loading, MessageScreen } from '../components/ui';
import { MESSAGES } from '../lib/messages';
import { parseQrContent } from '../lib/qr';
import { useUnread } from '../lib/unread';

export default function ScanScreen() {
  const [permission, requestPermission, refreshPermission] = useCameraPermissions();

  const { refresh: refreshUnread } = useUnread();
  useFocusEffect(useCallback(() => { void refreshUnread(); }, [refreshUnread]));

  // Người dùng có thể vừa bật quyền trong Cài đặt rồi quay lại app.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void refreshPermission();
      void refreshUnread();
    });
    return () => subscription.remove();
  }, [refreshPermission, refreshUnread]);

  if (!permission) return <Loading label="Đang mở camera…" />;
  if (permission.granted) return <Scanner />;

  const mustOpenSettings = !permission.canAskAgain;
  return (
    <MessageScreen
      title="Cho phép dùng camera"
      message={mustOpenSettings
        ? 'Bạn đã từ chối quyền camera nên app chưa quét được mã. Hãy bấm "Mở Cài đặt", chọn quyền Camera và cho phép, rồi quay lại app.'
        : 'App cần camera để quét mã QR dán trên thiết bị. App không chụp ảnh hay quay phim khi quét mã.'}
    >
      {mustOpenSettings
        ? <Button label="Mở Cài đặt" onPress={() => void Linking.openSettings()} />
        : <Button label="Tiếp tục" onPress={() => void requestPermission()} />}
    </MessageScreen>
  );
}

function Scanner() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  // Camera báo cùng một mã nhiều lần mỗi giây; chỉ xử lý lần đầu.
  const handled = useRef(false);

  useFocusEffect(useCallback(() => {
    handled.current = false;
    setInvalid(false);
    setFocused(true);
    return () => setFocused(false);
  }, []));

  function handleScan(content: string) {
    if (handled.current) return;
    handled.current = true;
    const uuid = parseQrContent(content);
    if (uuid) router.push({ pathname: '/qr/[uuid]', params: { uuid } });
    else setInvalid(true);
  }

  function scanAgain() {
    handled.current = false;
    setInvalid(false);
  }

  if (cameraError) {
    return (
      <MessageScreen title="Không mở được camera" message="Hãy đóng các app khác đang dùng camera rồi thử lại.">
        <Button label="Thử lại" onPress={() => setCameraError(false)} />
      </MessageScreen>
    );
  }

  return (
    <View style={styles.container}>
      {focused && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={invalid ? undefined : ({ data }) => handleScan(data)}
          onMountError={() => setCameraError(true)}
        />
      )}
      <View style={styles.frame} pointerEvents="none" />
      <View style={[styles.panel, { paddingBottom: insets.bottom + 20 }]}>
        {invalid ? (
          <>
            <Text style={[styles.panelText, styles.error]} accessibilityRole="alert">{MESSAGES.qrInvalid}</Text>
            <Button label="Quét lại" onPress={scanAgain} />
          </>
        ) : (
          <Text style={styles.panelText}>Đưa mã QR dán trên thiết bị vào giữa khung hình. Không cần đăng nhập để xem.</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  frame: {
    width: '70%', maxWidth: 300, aspectRatio: 1, margin: 'auto', borderWidth: 4, borderColor: colors.white, borderRadius: 20,
  },
  panel: { backgroundColor: colors.white, padding: 20, gap: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  panelText: { fontSize: 16, lineHeight: 24, color: colors.text, textAlign: 'center' },
  error: { color: colors.red },
});
