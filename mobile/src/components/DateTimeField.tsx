import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { formatDateTime } from '../lib/format';
import { colors } from './theme';
import { Button } from './ui';

interface DateTimeFieldProps {
  value: Date;
  onChange: (value: Date) => void;
}

/** Chọn ngày và giờ theo giờ Việt Nam. Android mở hộp thoại, iOS hiện bánh xe ngay dưới nút. */
export function DateTimeField({ value, onChange }: DateTimeFieldProps) {
  const [mode, setMode] = useState<'date' | 'time' | null>(null);
  const ios = Platform.OS === 'ios';

  return (
    <View style={styles.container}>
      <Text style={styles.value}>{formatDateTime(value)}</Text>
      <View style={styles.row}>
        <View style={styles.half}><Button kind="secondary" label="Đổi ngày" onPress={() => setMode('date')} /></View>
        <View style={styles.half}><Button kind="secondary" label="Đổi giờ" onPress={() => setMode('time')} /></View>
      </View>
      {mode && (
        <DateTimePicker
          key={mode}
          testID="date-time-picker"
          value={value}
          mode={mode}
          display={ios ? 'spinner' : 'default'}
          locale="vi-VN"
          is24Hour
          timeZoneName="Asia/Ho_Chi_Minh"
          themeVariant="light"
          maximumDate={mode === 'date' ? new Date() : undefined}
          onValueChange={(_event, next) => {
            if (!ios) setMode(null);
            onChange(next);
          }}
          onDismiss={() => setMode(null)}
        />
      )}
      {mode && ios && <Button kind="secondary" label="Xong" onPress={() => setMode(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  value: { fontSize: 18, lineHeight: 26, color: colors.text },
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
});
