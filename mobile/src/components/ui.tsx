import type { ReactNode } from 'react';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary';
  disabled?: boolean;
}

export const Button = ({ label, onPress, kind = 'primary', disabled = false }: ButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [styles.button, kind === 'secondary' && styles.secondary, (pressed || disabled) && styles.pressed]}
  >
    <Text style={[styles.buttonText, kind === 'secondary' && styles.secondaryText]}>{label}</Text>
  </Pressable>
);

/** Khung màn hình cuộn được, không bị bàn phím che, chừa phần tai thỏ và thanh điều hướng của điện thoại. */
export function Screen({ children, centered }: { children: ReactNode; centered?: boolean }) {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView style={styles.screen} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView
        style={styles.screen}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, centered && styles.centered, { paddingBottom: insets.bottom + 20 }]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export const Loading = ({ label }: { label: string }) => (
  <Screen centered>
    <ActivityIndicator size="large" color={colors.primary} />
    <Text style={styles.centerText} accessibilityLiveRegion="polite">{label}</Text>
  </Screen>
);

interface MessageScreenProps {
  title: string;
  message: string;
  children: ReactNode;
}

export const MessageScreen = ({ title, message, children }: MessageScreenProps) => (
  <Screen centered>
    <Text style={styles.title} accessibilityRole="header">{title}</Text>
    <Text style={styles.centerText} accessibilityRole="alert">{message}</Text>
    {children}
  </Screen>
);

/** Dòng báo lỗi dưới một ô nhập hoặc trên nút gửi. */
export const ErrorText = ({ children }: { children: string }) => (
  <Text style={styles.error} accessibilityRole="alert">{children}</Text>
);

const styles = StyleSheet.create({
  error: { fontSize: 16, lineHeight: 23, color: colors.red },
  screen: { flex: 1, backgroundColor: colors.white },
  content: { flexGrow: 1, padding: 20, gap: 16 },
  centered: { justifyContent: 'center' },
  title: { fontSize: 22, lineHeight: 30, fontWeight: '700', color: colors.text, textAlign: 'center' },
  centerText: { fontSize: 16, lineHeight: 24, color: colors.muted, textAlign: 'center' },
  button: {
    minHeight: 52, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, borderWidth: 1.5,
    borderColor: colors.primary, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
  secondary: { backgroundColor: colors.white },
  pressed: { opacity: 0.6 },
  buttonText: { fontSize: 17, fontWeight: '600', color: colors.white, textAlign: 'center' },
  secondaryText: { color: colors.primary },
});
