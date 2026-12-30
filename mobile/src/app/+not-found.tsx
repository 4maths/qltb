import { useRouter } from 'expo-router';
import { Button, MessageScreen } from '../components/ui';
import { MESSAGES } from '../lib/messages';

export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <MessageScreen title="Không mở được đường dẫn" message={MESSAGES.qrInvalid}>
      <Button label="Quét mã QR" onPress={() => router.replace('/')} />
    </MessageScreen>
  );
}
