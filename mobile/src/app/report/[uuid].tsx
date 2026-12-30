import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, getPublicEquipment, sendReport, type IssueType, type PublicEquipment } from '../../api/client';
import { DateTimeField } from '../../components/DateTimeField';
import { colors } from '../../components/theme';
import { Button, ErrorText, Loading, MessageScreen, Screen } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { MESSAGES } from '../../lib/messages';
import { photoFile, pickPhoto } from '../../lib/photo';
import { useSession, type Session } from '../../lib/session';

const ISSUE_TYPES: { value: IssueType; label: string }[] = [
  { value: 'CO_KHI', label: 'Cơ khí' },
  { value: 'DIEN_TU', label: 'Điện tử' },
  { value: 'PHAN_MEM', label: 'Phần mềm' },
  { value: 'MANG_KET_NOI', label: 'Mạng và kết nối' },
  { value: 'KHAC', label: 'Khác' },
];

export default function ReportScreen() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const { session } = useSession();
  const router = useRouter();
  const [equipment, setEquipment] = useState<PublicEquipment | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [code, setCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setFailure(null);
    getPublicEquipment(uuid).then(
      (found) => active && setEquipment(found),
      (error) => active && setFailure(error instanceof ApiError ? error : new ApiError(0, MESSAGES.server)),
    );
    return () => { active = false; };
  }, [uuid, attempt]);

  if (session === null) return <Redirect href={{ pathname: '/login', params: { uuid } }} />;
  if (code) return <Confirmation code={code} />;
  if (failure) {
    const invalid = failure.status === 404;
    return (
      <MessageScreen title="Chưa mở được phiếu báo hỏng" message={invalid ? MESSAGES.qrInvalid : failure.message}>
        {!invalid && <Button label="Thử lại" onPress={() => setAttempt((value) => value + 1)} />}
        <Button label="Quét mã khác" kind="secondary" onPress={() => router.dismissTo('/')} />
      </MessageScreen>
    );
  }
  if (!session || !equipment) return <Loading label="Đang mở phiếu báo hỏng…" />;
  return <ReportForm key={uuid} uuid={uuid} session={session} equipment={equipment} onSent={setCode} />;
}

interface ReportFormProps {
  uuid: string;
  session: Session;
  equipment: PublicEquipment;
  onSent: (code: string) => void;
}

function ReportForm({ uuid, session, equipment, onSent }: ReportFormProps) {
  const router = useRouter();
  // Sinh một lần khi mở phiếu. Gửi lại bao nhiêu lần vẫn dùng mã này nên không tạo phiếu trùng.
  const [requestId] = useState(() => Crypto.randomUUID());
  const [issueType, setIssueType] = useState<IssueType | null>(null);
  const [description, setDescription] = useState('');
  const [detectedAt, setDetectedAt] = useState(() => new Date());
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [noCamera, setNoCamera] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [sending, setSending] = useState(false);
  // Chặn bấm hai lần liền nhau, trước cả khi nút kịp khóa trên màn hình.
  const locked = useRef(false);

  /** Ô vừa được sửa thì bỏ dòng báo lỗi cũ của ô đó. */
  const clearError = (field: string) => setErrors(({ [field]: _old, ...rest }) => rest);

  async function choosePhoto(source: 'camera' | 'library') {
    if (photoBusy) return;
    setPhotoBusy(true);
    setNoCamera(false);
    const result = await pickPhoto(source);
    setPhotoBusy(false);
    if (result.kind === 'noPermission') setNoCamera(true);
    if (result.kind === 'canceled' || result.kind === 'noPermission') return;
    if (result.kind === 'picked') setPhotoUri(result.uri);
    clearError('image');
    if (result.kind === 'failed') setErrors((current) => ({ ...current, image: result.message }));
  }

  async function submit() {
    if (locked.current) return;
    const found: Record<string, string> = {};
    if (!issueType) found.issueType = 'Vui lòng chọn loại sự cố.';
    if (!description.trim()) found.description = 'Vui lòng nhập mô tả sự cố.';
    if (detectedAt.getTime() > Date.now()) found.detectedAt = 'Thời điểm phát hiện không được sau hiện tại.';
    setErrors(found);
    setFailure(null);
    if (!issueType || Object.keys(found).length) return;

    locked.current = true;
    setSending(true);
    try {
      const image = photoUri ? photoFile(photoUri) : null;
      const { code } = await sendReport(session.token, { qrUuid: uuid, requestId, issueType, description, detectedAt, image });
      onSent(code);
    } catch (cause) {
      const error = cause instanceof ApiError ? cause : new ApiError(0, MESSAGES.server);
      setFailure(error);
      setErrors(error.status === 400 ? error.fields : {});
      setSending(false);
    } finally {
      locked.current = false;
    }
  }

  return (
    <Screen>
      <View style={styles.info}>
        <Text style={styles.infoName}>{equipment.name}</Text>
        <Text style={styles.infoLine}>Đơn vị: {equipment.departmentName}</Text>
        <Text style={styles.infoLine}>Vị trí: {equipment.location}</Text>
        <Text style={styles.infoLine}>Người báo: {session.fullName}</Text>
      </View>

      <Field label="Loại sự cố" error={errors.issueType}>
        <View style={styles.choices} accessibilityRole="radiogroup">
          {ISSUE_TYPES.map(({ value, label }) => {
            const selected = value === issueType;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled: sending }}
                disabled={sending}
                onPress={() => { setIssueType(value); clearError('issueType'); }}
                style={[styles.choice, selected && styles.choiceSelected]}
              >
                <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Field>

      <Field label="Mô tả sự cố" error={errors.description}>
        <TextInput
          style={[styles.textArea, !!errors.description && styles.inputError]}
          accessibilityLabel="Mô tả sự cố"
          editable={!sending}
          maxLength={2000}
          multiline
          onChangeText={(text) => { setDescription(text); clearError('description'); }}
          placeholder="Ví dụ: Máy kẹt giấy, đèn đỏ nhấp nháy"
          placeholderTextColor={colors.muted}
          textAlignVertical="top"
          value={description}
        />
      </Field>

      <Field label="Thời điểm phát hiện" error={errors.detectedAt}>
        <View pointerEvents={sending ? 'none' : 'auto'}>
          <DateTimeField value={detectedAt} onChange={(next) => { setDetectedAt(next); clearError('detectedAt'); }} />
        </View>
      </Field>

      <Field label="Ảnh (không bắt buộc)" error={errors.image}>
        {photoUri && (
          <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="contain" accessibilityLabel="Ảnh sẽ gửi kèm" />
        )}
        <Button kind="secondary" label={photoUri ? 'Chụp lại' : 'Chụp ảnh'} disabled={sending || photoBusy} onPress={() => void choosePhoto('camera')} />
        <Button kind="secondary" label="Chọn ảnh có sẵn" disabled={sending || photoBusy} onPress={() => void choosePhoto('library')} />
        {photoUri && <Button kind="secondary" label="Bỏ ảnh" disabled={sending || photoBusy} onPress={() => { setPhotoUri(null); clearError('image'); }} />}
        {noCamera && (
          <>
            <ErrorText>App chưa được phép dùng camera. Bạn có thể chọn ảnh có sẵn, hoặc mở Cài đặt để cho phép.</ErrorText>
            <Button kind="secondary" label="Mở Cài đặt" onPress={() => void Linking.openSettings()} />
          </>
        )}
      </Field>

      {failure && <ErrorText>{failureText(failure)}</ErrorText>}
      {failure?.status === 401 && (
        // Mở đăng nhập chồng lên trên để nội dung phiếu vẫn còn khi quay lại.
        <Button kind="secondary" label="Đăng nhập lại" onPress={() => router.push('/login')} />
      )}
      <Button
        label={sending ? 'Đang gửi…' : failure ? 'Gửi lại' : 'Gửi báo hỏng'}
        disabled={sending || photoBusy}
        onPress={() => void submit()}
      />
    </Screen>
  );
}

function failureText(error: ApiError): string {
  if (error.message === MESSAGES.network) return MESSAGES.sendFailed;
  if (error.status === 401) return MESSAGES.sessionExpired;
  // Máy chủ web chặn tệp quá lớn trước khi tới API.
  if (error.status === 413) return MESSAGES.imageInvalid;
  const retryAt = new Date(error.fields.retryAt ?? '');
  if (error.status === 429 && !Number.isNaN(retryAt.getTime())) {
    // Làm tròn lên phút sau để đúng giờ hiển thị thì chắc chắn gửi được.
    return `${error.message} Bạn có thể gửi lại từ ${formatTime(new Date(retryAt.getTime() + 60_000))}.`;
  }
  return error.message;
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {!!error && <ErrorText>{error}</ErrorText>}
    </View>
  );
}

function Confirmation({ code }: { code: string }) {
  const router = useRouter();
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <MessageScreen title="Đã gửi báo hỏng" message="Cán bộ quản lý thiết bị đã nhận được phiếu. Mã phiếu của bạn:">
      <Text style={styles.code} selectable>{code}</Text>
      <Button
        label={copied ? 'Đã sao chép' : 'Sao chép mã phiếu'}
        onPress={() => { Clipboard.setStringAsync(code).then(setCopied, () => setCopied(false)); }}
      />
      {copied === false && <ErrorText>Chưa sao chép được. Bạn có thể nhấn giữ mã phiếu để sao chép.</ErrorText>}
      <Button label="Quét mã khác" kind="secondary" onPress={() => router.dismissTo('/')} />
    </MessageScreen>
  );
}

const styles = StyleSheet.create({
  info: { backgroundColor: colors.primarySoft, borderRadius: 10, padding: 16, gap: 4 },
  infoName: { fontSize: 18, lineHeight: 26, fontWeight: '700', color: colors.text },
  infoLine: { fontSize: 16, lineHeight: 23, color: colors.text },
  field: { gap: 10 },
  label: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.text },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choice: {
    minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center',
    borderWidth: 1.5, borderColor: colors.border, borderRadius: 24, backgroundColor: colors.white,
  },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  choiceText: { fontSize: 16, color: colors.text },
  choiceTextSelected: { color: colors.white, fontWeight: '600' },
  textArea: {
    minHeight: 120, borderWidth: 1.5, borderColor: colors.border, borderRadius: 10, padding: 14,
    fontSize: 16, lineHeight: 23, color: colors.text, backgroundColor: colors.white,
  },
  inputError: { borderColor: colors.red },
  photo: { width: '100%', height: 220, borderRadius: 10, backgroundColor: colors.primarySoft },
  code: { fontSize: 34, lineHeight: 46, fontWeight: '800', color: colors.primary, textAlign: 'center' },
});
