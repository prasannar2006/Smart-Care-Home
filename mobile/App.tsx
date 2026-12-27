import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import CareUpdates, { type CareEntry } from './CareUpdates';
import CareNotifications from './CareNotifications';
import AccountAccess from './AccountAccess';

type Appointment = {
  id: string;
  title: string;
  details: string | null;
  location: string | null;
  startsAt: string;
};
type AssistanceRequest = {
  id: string;
  message: string | null;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | 'CANCELLED';
  createdAt: string;
};
type ResidentDashboard = {
  resident: { firstName: string; lastName: string; room: { number: string; wing: string } | null };
  appointments: Appointment[];
  assistanceRequests: AssistanceRequest[];
};
type Tab = 'Home' | 'Appointments' | 'Updates' | 'Help' | 'Alerts';

const devHost = process.env.EXPO_PUBLIC_DEV_HOST;
const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'web'
  ? 'http://localhost:4000/api'
  : devHost ? `http://${devHost}:4000/api`
  : Platform.select({ android: 'http://10.0.2.2:4000/api', default: 'http://localhost:4000/api' })!);
const TOKEN_KEY = 'smartcare-resident-token';
const COLORS = { ink: '#193c35', green: '#1e6a5c', deep: '#173f37', muted: '#74847c', paper: '#f8f8f2', white: '#ffffff', line: '#e7ebe3', pale: '#eaf1e7', amber: '#f4e9c7', red: '#9b5145' };

async function readToken() {
  if (Platform.OS === 'web') return typeof localStorage === 'undefined' ? null : localStorage.getItem(TOKEN_KEY);
  return SecureStore.getItemAsync(TOKEN_KEY);
}
async function writeToken(token: string) {
  if (Platform.OS === 'web') { localStorage.setItem(TOKEN_KEY, token); return; }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}
async function removeToken() {
  if (Platform.OS === 'web') { localStorage.removeItem(TOKEN_KEY); return; }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function api<T>(path: string, token?: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not connect to Smart Care Home.');
  return body as T;
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<ResidentDashboard | null>(null);
  const [tab, setTab] = useState<Tab>('Home');
  const [email, setEmail] = useState('kamala.sharma@resident.smartcarehome.local');
  const [password, setPassword] = useState('');
  const [accessMode, setAccessMode] = useState<'change' | 'reset' | null>(null);
  const [temporaryToken, setTemporaryToken] = useState('');
  const [helpNote, setHelpNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadDashboard = useCallback(async (authToken: string) => {
    const data = await api<ResidentDashboard>('/resident/dashboard', authToken);
    setDashboard(data);
  }, []);

  useEffect(() => {
    let mounted = true;
    readToken().then(async saved => {
      if (!saved) return;
      try {
        const data = await api<ResidentDashboard>('/resident/dashboard', saved);
        if (mounted) { setToken(saved); setDashboard(data); }
      } catch {
        await removeToken();
      }
    }).catch(() => undefined).finally(() => { if (mounted) setStarting(false); });
    return () => { mounted = false; };
  }, []);

  const notificationRequest = useCallback(<T,>(path: string, method = 'GET', data?: unknown) => api<T>(path, token ?? undefined, method, data), [token]);
  const loadCareUpdates = useCallback(() => api<{ entries: CareEntry[] }>('/resident/care-observations', token ?? undefined), [token]);

  const openRequest = useMemo(() => dashboard?.assistanceRequests.find(item => item.status === 'OPEN' || item.status === 'ACKNOWLEDGED') ?? null, [dashboard]);

  async function signIn() {
    setError(''); setNotice(''); setBusy(true);
    try {
      const result = await api<{ token: string; requiresPasswordChange: boolean }>('/auth/login', undefined, 'POST', { email: email.trim(), password, role: 'RESIDENT' });
      if (result.requiresPasswordChange) { setTemporaryToken(result.token); setAccessMode('change'); return; }
      await writeToken(result.token);
      setToken(result.token); setPassword('');
      await loadDashboard(result.token);
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); setStarting(false); }
  }

  async function refresh() {
    if (!token) return;
    setRefreshing(true); setError('');
    try { await loadDashboard(token); } catch (e) { setError(messageOf(e)); }
    finally { setRefreshing(false); }
  }

  async function requestHelp() {
    if (!token || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api('/resident/assistance-requests', token, 'POST', { message: helpNote.trim() || undefined });
      setHelpNote(''); setNotice('Your request has been sent to the care team.'); await loadDashboard(token);
    } catch (e) {
      setError(messageOf(e));
      if (messageOf(e).includes('already has an open')) await loadDashboard(token).catch(() => undefined);
    } finally { setBusy(false); }
  }

  async function cancelHelpRequest(request: AssistanceRequest) {
    if (!token || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/resident/assistance-requests/${request.id}/cancel`, token, 'PATCH');
      setNotice('Your request was cancelled.'); await loadDashboard(token);
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await removeToken().catch(() => undefined);
    setToken(null); setDashboard(null); setTab('Home'); setError(''); setNotice('');
  }

  if (starting) return <Centered><ActivityIndicator color={COLORS.green} size="large" /><Text style={styles.loadingText}>Opening your care space…</Text></Centered>;
  if (accessMode) return <AccountAccess mode={accessMode} temporaryToken={temporaryToken} currentPassword={password}
    request={api} onBack={() => { setAccessMode(null); setTemporaryToken(''); setPassword(''); }}
    onDone={async (newToken) => {
      setAccessMode(null); setTemporaryToken(''); setPassword('');
      if (newToken) {
        await writeToken(newToken); setToken(newToken);
        try { await loadDashboard(newToken); } catch (e) { setError(messageOf(e)); }
      } else setError('Password reset. Please sign in.');
    }} />;
  if (!token || !dashboard) return <Login email={email} setEmail={setEmail} password={password} setPassword={setPassword} busy={busy} error={error} onSignIn={signIn} onForgot={() => { setError(''); setAccessMode('reset'); }} />;

  const firstName = dashboard.resident.firstName;
  const nextAppointment = dashboard.appointments[0];
  return <SafeAreaView style={styles.safeArea}>
    <StatusBar barStyle="dark-content" />
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.brandRow}><View style={styles.brandMark}><Text style={styles.brandHeart}>♥</Text></View><Text style={styles.brandName}>Smart Care Home</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={signOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable>
      </View>
      {error ? <Notice text={error} type="error" /> : null}
      {notice ? <Notice text={notice} type="success" /> : null}
      {tab === 'Alerts' ? <CareNotifications request={notificationRequest} /> : tab === 'Updates' ? <CareUpdates load={loadCareUpdates} /> : <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={COLORS.green} />}
      >
        {tab === 'Home' && <>
          <Text style={styles.eyebrow}>YOUR CARE SPACE</Text>
          <Text style={styles.title}>Hello, {firstName}.</Text>
          <Text style={styles.subtitle}>Your care connection, all in one place.</Text>
          <View style={styles.roomCard}>
            <Text style={styles.roomLabel}>YOUR ROOM</Text>
            <Text style={styles.roomNumber}>{dashboard.resident.room?.number ?? 'Room to be confirmed'}</Text>
            {dashboard.resident.room && <Text style={styles.roomWing}>{dashboard.resident.room.wing}</Text>}
          </View>
          <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Coming up</Text><Pressable onPress={() => setTab('Appointments')}><Text style={styles.link}>See all</Text></Pressable></View>
          {nextAppointment ? <AppointmentCard appointment={nextAppointment} featured /> : <EmptyCard title="Nothing scheduled yet" text="Your upcoming appointments will appear here." />}
          <Text style={styles.sectionTitle}>Need a hand?</Text>
          <HelpCard busy={busy} openRequest={openRequest} onPress={() => setTab('Help')} />
        </>}
        {tab === 'Appointments' && <>
          <Text style={styles.eyebrow}>YOUR SCHEDULE</Text>
          <Text style={styles.title}>Appointments</Text>
          <Text style={styles.subtitle}>Your upcoming visits and check-ins.</Text>
          {dashboard.appointments.length ? dashboard.appointments.map((appointment, index) => <AppointmentCard key={appointment.id} appointment={appointment} featured={index === 0} />) : <EmptyCard title="No upcoming appointments" text="If a new appointment is arranged, it will appear here." />}
        </>}
        {tab === 'Help' && <>
          <Text style={styles.eyebrow}>WE’RE HERE FOR YOU</Text>
          <Text style={styles.title}>Ask for help</Text>
          <Text style={styles.subtitle}>Your care team will see your request.</Text>
          {openRequest ? <View style={styles.requestCard}>
            <View style={styles.requestIcon}><Text style={styles.requestIconText}>✓</Text></View>
            <Text style={styles.requestTitle}>{openRequest.status === 'OPEN' ? 'Your request was sent to the care team' : 'A team member is responding'}</Text>
            <Text style={styles.requestCopy}>{openRequest.message || 'You asked your care team for assistance.'}</Text>
            <Text style={styles.requestTime}>Requested {formatTime(openRequest.createdAt)}</Text>
            {openRequest.status === 'OPEN' && <Pressable style={styles.cancelButton} disabled={busy} onPress={() => cancelHelpRequest(openRequest)}><Text style={styles.cancelText}>{busy ? 'Please wait…' : 'Cancel request'}</Text></Pressable>}
          </View> : <View style={styles.helpForm}>
            <Text style={styles.helpFormTitle}>What do you need?</Text>
            <Text style={styles.helpFormCopy}>You can send a quick request or add a short note for your care team.</Text>
            <TextInput
              value={helpNote}
              onChangeText={setHelpNote}
              placeholder="Optional note (for example: help with my chair)"
              placeholderTextColor="#8a9990"
              multiline
              maxLength={300}
              accessibilityLabel="Optional note for your care team"
              style={styles.noteInput}
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Send help request" style={({ pressed }) => [styles.helpButton, pressed && styles.pressed, busy && styles.disabled]} disabled={busy} onPress={requestHelp}>
              {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.helpButtonIcon}>✦</Text>}
              <Text style={styles.helpButtonText}>{busy ? 'Sending…' : 'Request help now'}</Text>
            </Pressable>
            <Text style={styles.helpFootnote}>For emergencies, use your care home’s emergency procedure or call for immediate help.</Text>
          </View>}
        </>}
      </ScrollView>}
      <View style={styles.tabBar}>
        {(['Home', 'Appointments', 'Updates', 'Help', 'Alerts'] as Tab[]).map(item => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }} onPress={() => { setTab(item); setError(''); setNotice(''); }} style={styles.tabButton}>
          <Text style={[styles.tabIcon, tab === item && styles.tabIconActive]}>{item === 'Home' ? '⌂' : item === 'Appointments' ? '▦' : item === 'Updates' ? '≡' : item === 'Alerts' ? '♧' : '♡'}</Text>
          <Text style={[styles.tabLabel, tab === item && styles.tabLabelActive]}>{item}</Text>
        </Pressable>)}
      </View>
    </View>
  </SafeAreaView>;
}

function Login({ email, setEmail, password, setPassword, busy, error, onSignIn, onForgot }: { email: string; setEmail: (value: string) => void; password: string; setPassword: (value: string) => void; busy: boolean; error: string; onSignIn: () => void; onForgot: () => void }) {
  return <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
    <KeyboardAvoidingView style={styles.loginScreen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.loginBrand}><View style={styles.brandMarkLight}><Text style={styles.brandHeart}>♥</Text></View><Text style={styles.loginBrandText}>Smart Care Home</Text></View>
      <View style={styles.loginCopy}><Text style={styles.eyebrowLight}>YOUR CARE SPACE</Text><Text style={styles.loginTitle}>A little closer.{"\n"}Every single day.</Text><Text style={styles.loginSubtitle}>A simple way to stay connected to your care.</Text></View>
      <View style={styles.loginForm}>
        <Text style={styles.loginFormTitle}>Sign in to your account</Text>
        <Text style={styles.fieldLabel}>Email address</Text>
        <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" placeholder="Your invited email" placeholderTextColor="#92a097" style={styles.input} accessibilityLabel="Email address" />
        <Text style={styles.fieldLabel}>Password</Text>
        <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="password" placeholder="Enter your password" placeholderTextColor="#92a097" style={styles.input} accessibilityLabel="Password" onSubmitEditing={onSignIn} />
        <Pressable accessibilityRole="button" onPress={onForgot}><Text style={styles.link}>Forgot password?</Text></Pressable>
        {error ? <Text accessibilityRole="alert" style={styles.loginError}>{error}</Text> : null}
        <Pressable accessibilityRole="button" style={({ pressed }) => [styles.loginButton, pressed && styles.pressed, busy && styles.disabled]} disabled={busy} onPress={onSignIn}>
          {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.loginButtonText}>Sign in</Text>}
        </Pressable>
        <Text style={styles.loginFootnote}>Resident accounts are provided by your care home.</Text>
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function AppointmentCard({ appointment, featured = false }: { appointment: Appointment; featured?: boolean }) {
  return <View style={[styles.appointmentCard, featured && styles.appointmentFeatured]}>
    <View style={styles.appointmentDate}><Text style={styles.appointmentDay}>{new Date(appointment.startsAt).getDate()}</Text><Text style={styles.appointmentMonth}>{new Intl.DateTimeFormat('en', { month: 'short' }).format(new Date(appointment.startsAt)).toUpperCase()}</Text></View>
    <View style={styles.appointmentBody}><Text style={styles.appointmentTime}>{formatDateTime(appointment.startsAt)}</Text><Text style={styles.appointmentTitle}>{appointment.title}</Text>{appointment.details ? <Text style={styles.appointmentDetails}>{appointment.details}</Text> : null}{appointment.location ? <Text style={styles.appointmentLocation}>⌖  {appointment.location}</Text> : null}</View>
  </View>;
}

function HelpCard({ busy, openRequest, onPress }: { busy: boolean; openRequest: AssistanceRequest | null; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.quickHelp, pressed && styles.pressed]}>
    <View style={styles.quickHelpIcon}><Text style={styles.quickHelpHeart}>♥</Text></View>
    <View style={styles.quickHelpCopy}><Text style={styles.quickHelpTitle}>{busy ? 'Sending your request…' : openRequest ? 'Your care team has your request' : 'Ask your care team for help'}</Text><Text style={styles.quickHelpText}>{openRequest ? 'Tap to see request status' : 'One tap to send a request'}</Text></View>
    <Text style={styles.quickHelpArrow}>›</Text>
  </Pressable>;
}

function EmptyCard({ title, text }: { title: string; text: string }) {
  return <View style={styles.emptyCard}><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyText}>{text}</Text></View>;
}

function Notice({ text, type }: { text: string; type: 'error' | 'success' }) {
  return <View accessibilityRole="alert" style={[styles.notice, type === 'error' ? styles.noticeError : styles.noticeSuccess]}><Text style={styles.noticeText}>{text}</Text></View>;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <SafeAreaView style={styles.safeArea}><StatusBar barStyle="dark-content" /><View style={styles.centered}>{children}</View></SafeAreaView>;
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en', { weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}
function formatTime(value: string) {
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}
function messageOf(error: unknown) { return error instanceof Error ? error.message : 'Something went wrong. Please try again.'; }

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.paper },
  screen: { flex: 1, backgroundColor: COLORS.paper },
  header: { minHeight: 62, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: COLORS.line },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 30, height: 30, borderRadius: 9, backgroundColor: '#dcebba', alignItems: 'center', justifyContent: 'center' },
  brandMarkLight: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#dcebba', alignItems: 'center', justifyContent: 'center' },
  brandHeart: { color: COLORS.green, fontSize: 18 },
  brandName: { color: COLORS.ink, fontWeight: '700', fontSize: 15 },
  signOut: { padding: 9 }, signOutText: { color: COLORS.green, fontSize: 13, fontWeight: '600' },
  scroll: { flex: 1 }, scrollContent: { padding: 20, paddingBottom: 26 },
  eyebrow: { color: '#6c8d7e', fontSize: 11, letterSpacing: 1.5, fontWeight: '700', marginTop: 8 },
  title: { fontSize: 30, lineHeight: 36, color: COLORS.ink, fontWeight: '600', marginTop: 7 },
  subtitle: { fontSize: 15, lineHeight: 22, color: COLORS.muted, marginTop: 5, marginBottom: 20 },
  roomCard: { backgroundColor: COLORS.deep, borderRadius: 16, padding: 19, marginBottom: 22 },
  roomLabel: { color: '#c6d6c8', fontSize: 10, letterSpacing: 1.3, fontWeight: '700' },
  roomNumber: { color: COLORS.white, fontSize: 25, fontWeight: '600', marginTop: 9 }, roomWing: { color: '#d0ddd1', fontSize: 14, marginTop: 3 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  sectionTitle: { fontSize: 19, color: COLORS.ink, fontWeight: '600', marginBottom: 10 }, link: { color: COLORS.green, fontSize: 13, fontWeight: '700' },
  appointmentCard: { flexDirection: 'row', gap: 14, backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.line, padding: 15, marginBottom: 12 },
  appointmentFeatured: { borderColor: '#dce8d8', backgroundColor: '#ffffff' },
  appointmentDate: { width: 52, height: 58, borderRadius: 12, backgroundColor: COLORS.pale, alignItems: 'center', justifyContent: 'center' },
  appointmentDay: { color: COLORS.green, fontSize: 22, lineHeight: 25, fontWeight: '700' }, appointmentMonth: { color: COLORS.green, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  appointmentBody: { flex: 1, paddingTop: 1 }, appointmentTime: { color: '#648474', fontSize: 12, fontWeight: '700', marginBottom: 4 },
  appointmentTitle: { color: COLORS.ink, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  appointmentDetails: { color: COLORS.muted, fontSize: 13, lineHeight: 19, marginTop: 4 }, appointmentLocation: { color: '#71857a', fontSize: 12, marginTop: 8 },
  quickHelp: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 15, backgroundColor: COLORS.white, borderColor: COLORS.line, borderWidth: 1, padding: 14, marginTop: 2 },
  quickHelpIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#f7e9e4', alignItems: 'center', justifyContent: 'center' }, quickHelpHeart: { color: '#9b5145', fontSize: 21 },
  quickHelpCopy: { flex: 1 }, quickHelpTitle: { color: COLORS.ink, fontSize: 14, fontWeight: '700' }, quickHelpText: { color: COLORS.muted, fontSize: 12, marginTop: 4 }, quickHelpArrow: { fontSize: 27, color: '#719482' },
  tabBar: { minHeight: 68, borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: COLORS.white, flexDirection: 'row', justifyContent: 'space-around', paddingBottom: Platform.OS === 'ios' ? 6 : 4 },
  tabButton: { minWidth: 85, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 7 }, tabIcon: { fontSize: 22, color: '#85948b' }, tabIconActive: { color: COLORS.green }, tabLabel: { color: '#85948b', fontSize: 11, fontWeight: '500' }, tabLabelActive: { color: COLORS.green, fontWeight: '700' },
  emptyCard: { backgroundColor: COLORS.white, borderRadius: 14, padding: 19, borderWidth: 1, borderColor: COLORS.line, marginBottom: 16 }, emptyTitle: { color: COLORS.ink, fontSize: 15, fontWeight: '700' }, emptyText: { color: COLORS.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  helpForm: { backgroundColor: COLORS.white, borderRadius: 16, borderColor: COLORS.line, borderWidth: 1, padding: 18 }, helpFormTitle: { color: COLORS.ink, fontSize: 18, fontWeight: '700' }, helpFormCopy: { color: COLORS.muted, fontSize: 14, lineHeight: 20, marginTop: 5 },
  noteInput: { minHeight: 104, marginTop: 17, borderWidth: 1, borderColor: COLORS.line, backgroundColor: '#fcfcf8', borderRadius: 11, padding: 12, color: COLORS.ink, fontSize: 14, textAlignVertical: 'top' },
  helpButton: { minHeight: 58, borderRadius: 13, backgroundColor: COLORS.green, marginTop: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }, helpButtonIcon: { color: COLORS.white, fontSize: 20 }, helpButtonText: { color: COLORS.white, fontSize: 16, fontWeight: '700' },
  helpFootnote: { color: '#87958d', fontSize: 12, lineHeight: 18, marginTop: 13 }, requestCard: { backgroundColor: '#edf5ea', borderColor: '#dcebdd', borderWidth: 1, borderRadius: 16, padding: 18, alignItems: 'flex-start' },
  requestIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#dcebd8', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }, requestIconText: { fontSize: 17, fontWeight: '700', color: COLORS.green }, requestTitle: { color: COLORS.ink, fontSize: 17, fontWeight: '700', lineHeight: 23 }, requestCopy: { color: COLORS.muted, fontSize: 14, lineHeight: 20, marginTop: 6 }, requestTime: { color: '#71867a', fontSize: 12, marginTop: 11 },
  cancelButton: { minHeight: 43, paddingHorizontal: 12, justifyContent: 'center', marginTop: 8 }, cancelText: { color: COLORS.red, fontWeight: '700', fontSize: 13 },
  notice: { marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 10 }, noticeError: { backgroundColor: '#f8e8e5' }, noticeSuccess: { backgroundColor: '#e5f2e2' }, noticeText: { color: COLORS.ink, fontSize: 13, lineHeight: 18 },
  loginScreen: { flex: 1, backgroundColor: COLORS.deep, paddingHorizontal: 24, paddingTop: 18, paddingBottom: 22 },
  loginBrand: { flexDirection: 'row', alignItems: 'center', gap: 11 }, loginBrandText: { color: COLORS.white, fontSize: 15, fontWeight: '700' },
  loginCopy: { marginTop: 43, marginBottom: 27 }, eyebrowLight: { color: '#c4d5b5', fontSize: 10, fontWeight: '700', letterSpacing: 1.4 }, loginTitle: { color: COLORS.white, fontSize: 31, lineHeight: 38, marginTop: 12, fontWeight: '500' }, loginSubtitle: { color: '#c2d2c8', fontSize: 14, lineHeight: 21, marginTop: 8 },
  loginForm: { borderRadius: 18, backgroundColor: COLORS.paper, padding: 19 }, loginFormTitle: { color: COLORS.ink, fontSize: 18, fontWeight: '700', marginBottom: 17 }, fieldLabel: { color: '#597368', fontSize: 13, fontWeight: '600', marginTop: 9, marginBottom: 7 }, input: { minHeight: 51, backgroundColor: COLORS.white, borderColor: COLORS.line, borderWidth: 1, borderRadius: 10, color: COLORS.ink, paddingHorizontal: 12, fontSize: 15 },
  loginButton: { minHeight: 53, backgroundColor: COLORS.green, borderRadius: 11, marginTop: 18, alignItems: 'center', justifyContent: 'center' }, loginButtonText: { color: COLORS.white, fontSize: 16, fontWeight: '700' }, loginError: { color: COLORS.red, fontSize: 13, lineHeight: 18, marginTop: 11 }, loginFootnote: { textAlign: 'center', fontSize: 11, color: '#829087', marginTop: 14, lineHeight: 17 },
  centered: { flex: 1, backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', gap: 12 }, loadingText: { color: COLORS.muted, fontSize: 14 }, pressed: { opacity: 0.86 }, disabled: { opacity: 0.65 },
});
