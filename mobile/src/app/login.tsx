import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { ApiError, loginByPhone } from '../api/client';
import { colors } from '../components/theme';
import { Button, ErrorText, Screen } from '../components/ui';
import { MESSAGES } from '../lib/messages';
import { useSession } from '../lib/session';

/** Có uuid: đăng nhập xong mở phiếu báo hỏng của máy đó. Không có: quay lại màn hình trước. */
export default function LoginScreen() {
  const { uuid } = useLocalSearchParams<{ uuid?: string }>();
  const router = useRouter();
  const { signIn } = useSession();
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    const digits = phone.replace(/[\s.-]/g, '');
    if (!/^0\d{9}$/.test(digits)) {
      setError('Số điện thoại phải gồm 10 chữ số và bắt đầu bằng số 0.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { token, user } = await loginByPhone(digits);
      await signIn({ token, fullName: user.fullName });
      if (uuid) router.replace({ pathname: '/report/[uuid]', params: { uuid } });
      else if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.message : MESSAGES.server;
      setError(message === MESSAGES.network ? MESSAGES.loginFailed : message);
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={styles.intro}>Nhập số điện thoại đã đăng ký với cơ quan để báo hỏng thiết bị. Không cần mật khẩu.</Text>
      <Text style={styles.label} nativeID="phone-label">Số điện thoại</Text>
      <TextInput
        style={[styles.input, !!error && styles.inputError]}
        accessibilityLabel="Số điện thoại"
        accessibilityLabelledBy="phone-label"
        autoComplete="tel"
        autoFocus
        inputMode="numeric"
        keyboardType="number-pad"
        maxLength={16}
        onChangeText={setPhone}
        onSubmitEditing={() => void submit()}
        textContentType="telephoneNumber"
        value={phone}
      />
      {!!error && <ErrorText>{error}</ErrorText>}
      <Button label={busy ? 'Đang đăng nhập…' : 'Đăng nhập'} disabled={busy} onPress={() => void submit()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 16, lineHeight: 24, color: colors.muted },
  label: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  input: {
    minHeight: 56, borderWidth: 1.5, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 16,
    fontSize: 22, color: colors.text, backgroundColor: colors.white,
  },
  inputError: { borderColor: colors.red },
});
