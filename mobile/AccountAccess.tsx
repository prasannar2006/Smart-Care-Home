import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';

type Props = {
  mode: 'change' | 'reset';
  temporaryToken: string;
  currentPassword: string;
  request: <T>(path: string, token?: string, method?: string, data?: unknown) => Promise<T>;
  onBack: () => void;
  onDone: (token?: string) => Promise<void>;
};

export default function AccountAccess({ mode, temporaryToken, currentPassword, request, onBack, onDone }: Props) {
  const [step, setStep] = useState<'email' | 'code'>(mode === 'change' ? 'code' : 'email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    setMessage(''); setBusy(true);
    try {
      if (step === 'email') {
        const result = await request<{ message: string }>('/auth/forgot-password', undefined, 'POST', { email: email.trim() });
        setMessage(result.message); setStep('code'); return;
      }
      if (password !== confirm) throw new Error('Passwords do not match.');
      if (mode === 'change') {
        const result = await request<{ token: string }>('/auth/change-password', temporaryToken, 'POST', { currentPassword, newPassword: password });
        await onDone(result.token);
      } else {
        await request('/auth/reset-password', undefined, 'POST', { code: code.trim(), newPassword: password });
        await onDone();
      }
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Unable to complete the request.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={styles.safe}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.body}>
    <View style={styles.card}>
      <Text style={styles.brand}>SMART CARE HOME</Text>
      <Text style={styles.title}>{mode === 'change' ? 'Change your temporary password' : 'Reset your password'}</Text>
      <Text style={styles.copy}>{mode === 'change' ? 'Choose a new password to open your care space.' : step === 'email' ? 'Enter your account email to request a reset code.' : 'Enter the code from your email and choose a new password.'}</Text>
      {step === 'email' ? <><Text style={styles.label}>Email address</Text><TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" /></> : <>
        {mode === 'reset' && <><Text style={styles.label}>Reset code</Text><TextInput style={styles.input} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} /></>}
        <Text style={styles.label}>New password</Text><TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
        <Text style={styles.label}>Confirm password</Text><TextInput style={styles.input} value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" />
      </>}
      {!!message && <Text accessibilityRole="alert" style={styles.copy}>{message}</Text>}
      <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={submit}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{step === 'email' ? 'Send reset code' : 'Save password'}</Text>}
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onBack}><Text style={styles.back}>Back to sign in</Text></Pressable>
    </View>
  </KeyboardAvoidingView></SafeAreaView>;
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f8f8f2' },
  body: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { gap: 12 },
  brand: { color: '#1e6a5c', fontSize: 12, fontWeight: '700' },
  title: { color: '#193c35', fontSize: 28, fontWeight: '600' },
  copy: { color: '#526b60', fontSize: 15 },
  label: { color: '#193c35', fontSize: 14, fontWeight: '600' },
  input: { backgroundColor: '#fff', borderColor: '#dce4da', borderWidth: 1, borderRadius: 8, padding: 12, color: '#193c35' },
  button: { backgroundColor: '#1e6a5c', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
  back: { color: '#1e6a5c', textAlign: 'center', padding: 8 },
});
