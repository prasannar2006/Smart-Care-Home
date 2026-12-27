import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { EntryCard, type CareEntry } from './CareEntryCard';
import { theme } from './theme';

export type CareRequest = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Resident = { id: string; firstName: string; lastName: string; room?: { number: string; wing: string } | null };
type Task = { id: string; title: string; status: string; type: string; dueAt?: string | null; resident?: Resident | null };
type HelpRequest = { id: string; status: string; message?: string | null; resident: { firstName: string; lastName: string; room?: { number: string } | null } };
type Dashboard = { residents: Resident[]; tasks: Task[] };
type Tab = 'Overview' | 'Tasks' | 'Record';
type Field = 'activity' | 'note' | 'systolic' | 'diastolic' | 'pulse' | 'temperature' | 'oxygen';

const fields: { key: Field; label: string; numeric?: boolean }[] = [
  { key: 'activity', label: 'Activity' }, { key: 'note', label: 'Care note' },
  { key: 'systolic', label: 'Systolic pressure (mmHg)', numeric: true },
  { key: 'diastolic', label: 'Diastolic pressure (mmHg)', numeric: true },
  { key: 'pulse', label: 'Pulse (bpm)', numeric: true },
  { key: 'temperature', label: 'Temperature (°C)', numeric: true },
  { key: 'oxygen', label: 'Oxygen (%)', numeric: true },
];
const emptyForm = { activity: '', note: '', systolic: '', diastolic: '', pulse: '', temperature: '', oxygen: '' };
const tabs: Tab[] = ['Overview', 'Tasks', 'Record'];
const nameOf = (resident: { firstName: string; lastName: string }) => resident.firstName + ' ' + resident.lastName;
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';

export default function NurseDashboard({ request, nurseName, shiftLabel }: { request: CareRequest; nurseName: string; shiftLabel: string }) {
  const [tab, setTab] = useState<Tab>('Overview');
  const [residents, setResidents] = useState<Resident[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [help, setHelp] = useState<HelpRequest[]>([]);
  const [selected, setSelected] = useState('');
  const [entries, setEntries] = useState<CareEntry[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [shared, setShared] = useState(false);
  const [loading, setLoading] = useState(true);
  const [entryLoading, setEntryLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [dashboard, assistance] = await Promise.all([
        request<Dashboard>('/nursing/dashboard'),
        request<{ requests: HelpRequest[] }>('/nursing/assistance-requests'),
      ]);
      setResidents(dashboard.residents); setTasks(dashboard.tasks); setHelp(assistance.requests);
    } catch (e) { setError(errorText(e)); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    let active = true;
    setEntries([]);
    if (!selected) { setEntryLoading(false); return () => { active = false; }; }
    setEntryLoading(true);
    void request<{ entries: CareEntry[] }>('/nursing/care-observations?residentId=' + encodeURIComponent(selected))
      .then(result => { if (active) setEntries(result.entries); })
      .catch(e => { if (active) setError(errorText(e)); })
      .finally(() => { if (active) setEntryLoading(false); });
    return () => { active = false; };
  }, [request, selected]);

  function chooseResident(id: string) {
    if (selected !== id) { setSelected(id); setForm(emptyForm); setShared(false); }
    setError(''); setMessage('');
  }
  function goTo(next: Tab) { setTab(next); setError(''); setMessage(''); }

  async function save() {
    setError(''); setMessage('');
    if (!selected || !form.activity.trim()) { setError('Choose a resident and enter an activity.'); return; }
    const data: Record<string, unknown> = { residentId: selected, activity: form.activity.trim(), note: form.note.trim(), shared };
    for (const field of fields.filter(item => item.numeric)) {
      const value = form[field.key].trim();
      if (!value) continue;
      const number = Number(value);
      if (!Number.isFinite(number) || number <= 0 || (field.key !== 'temperature' && !Number.isInteger(number))) {
        setError('Check ' + field.label + '.'); return;
      }
      if (field.key === 'oxygen' && number > 100) { setError('Oxygen must be 100% or less.'); return; }
      data[field.key] = number;
    }
    if (!!form.systolic.trim() !== !!form.diastolic.trim()) { setError('Enter both blood pressure values.'); return; }
    setBusy(true);
    try {
      const result = await request<{ entry: CareEntry }>('/nursing/care-observations', 'POST', data);
      setEntries(old => [result.entry, ...old]); setForm(emptyForm); setShared(false); setMessage('Care entry saved.');
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  async function completeTask(id: string) {
    setBusy(true); setError(''); setMessage('');
    try {
      await request('/nursing/tasks/' + encodeURIComponent(id) + '/status', 'PATCH', { status: 'COMPLETED' });
      setTasks(old => old.filter(task => task.id !== id)); setMessage('Task completed.');
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  async function updateHelp(id: string, status: 'ACKNOWLEDGED' | 'RESOLVED') {
    setBusy(true); setError(''); setMessage('');
    try {
      await request('/nursing/assistance-requests/' + encodeURIComponent(id), 'PATCH', { status });
      setHelp(old => status === 'RESOLVED' ? old.filter(item => item.id !== id) : old.map(item => item.id === id ? { ...item, status } : item));
      setMessage(status === 'RESOLVED' ? 'Request resolved.' : 'Request acknowledged.');
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  return <View style={styles.screen}>
    <View style={styles.header}><Text style={styles.brand}>♥  SMART CARE HOME</Text><Text style={styles.headerTitle}>Nursing workspace</Text></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!message && <Text accessibilityRole="alert" style={styles.notice}>{message}</Text>}
      {loading && <ActivityIndicator color={theme.green} />}
      {tab === 'Overview' && <>
        <Text style={styles.heading}>Hello, {nurseName.split(' ')[0]}.</Text>
        <Text style={styles.copy}>{shiftLabel}</Text>
        <Text style={styles.copy}>Your care tasks and requests at a glance.</Text>
        <View style={styles.metrics}>
          {[['Residents', residents.length], ['Open tasks', tasks.filter(t => t.type === 'CARE_TASK').length], ['Help requests', help.length]].map(([label, count]) =>
            <View key={String(label)} style={styles.metric}><Text style={styles.number}>{count}</Text><Text style={styles.small}>{label}</Text></View>)}
        </View>
        <View style={styles.row}><Text style={styles.section}>Your assigned duties</Text><Pressable onPress={() => goTo('Tasks')}><Text style={styles.link}>View all</Text></Pressable></View>
        {!loading && !tasks.length && <Text style={styles.copy}>All assigned duties are complete.</Text>}
        {tasks.slice(0, 2).map(task => <View key={task.id} style={styles.card}>
          <Text style={styles.label}>{task.title}</Text>
          <Text style={styles.small}>{task.resident ? nameOf(task.resident) + ' · ' : ''}{task.status.replaceAll('_', ' ')}</Text>
        </View>)}
        <View style={styles.row}><Text style={styles.section}>Assistance requests</Text><Pressable onPress={refresh}><Text style={styles.link}>Refresh</Text></Pressable></View>
        {!loading && !help.length && <Text style={styles.copy}>No open assistance requests.</Text>}
        {help.map(item => <View key={item.id} style={styles.card}>
          <Text style={styles.label}>{nameOf(item.resident)}</Text>
          <Text style={styles.small}>{item.resident.room?.number ?? 'Room unassigned'} · {item.status}</Text>
          {!!item.message && <Text style={styles.copy}>{item.message}</Text>}
          <Pressable disabled={busy} onPress={() => updateHelp(item.id, item.status === 'OPEN' ? 'ACKNOWLEDGED' : 'RESOLVED')}>
            <Text style={styles.link}>{item.status === 'OPEN' ? 'Acknowledge' : 'Resolve request'}</Text>
          </Pressable>
        </View>)}
        <Pressable style={styles.button} onPress={() => goTo('Record')}><Text style={styles.buttonText}>Record daily care</Text></Pressable>
      </>}
      {tab === 'Tasks' && <>
        <View style={styles.row}><Text style={styles.heading}>Assigned tasks</Text><Pressable onPress={refresh}><Text style={styles.link}>Refresh</Text></Pressable></View>
        {!loading && !tasks.length && <Text style={styles.copy}>No open tasks assigned.</Text>}
        {tasks.map(task => <View key={task.id} style={styles.card}>
          <Text style={styles.label}>{task.title}</Text>
          {!!task.resident && <Text style={styles.copy}>{nameOf(task.resident)}</Text>}
          <Text style={styles.small}>{task.status.replaceAll('_', ' ')}{task.dueAt ? ' · ' + new Date(task.dueAt).toLocaleString() : ''}</Text>
          {task.type === 'CARE_TASK' && <Pressable disabled={busy} onPress={() => completeTask(task.id)}><Text style={styles.link}>Mark complete</Text></Pressable>}
        </View>)}
      </>}
      {tab === 'Record' && <>
        <Text style={styles.heading}>Record daily care</Text>
        <Text style={styles.label}>Select resident</Text>
        {residents.map(resident => <Pressable key={resident.id} accessibilityRole="button" onPress={() => chooseResident(resident.id)}
          style={[styles.choice, selected === resident.id && styles.selected]}>
          <Text style={styles.label}>{nameOf(resident)}</Text><Text style={styles.small}>{resident.room?.number ?? 'Room unassigned'}</Text>
        </Pressable>)}
        {!!selected && <>
          <Text style={styles.section}>Care entry</Text>
          {fields.map(field => <View key={field.key}><Text style={styles.label}>{field.label}</Text>
            <TextInput accessibilityLabel={field.label} style={styles.input} value={form[field.key]}
              onChangeText={value => setForm(old => ({ ...old, [field.key]: value }))}
              keyboardType={field.numeric ? 'decimal-pad' : 'default'} multiline={field.key === 'note'} />
          </View>)}
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: shared }} onPress={() => setShared(!shared)}>
            <Text style={styles.choiceText}>{shared ? '☑' : '☐'} Share with the resident and linked family</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={save}>
            {busy ? <ActivityIndicator color={theme.white} /> : <Text style={styles.buttonText}>Save care entry</Text>}
          </Pressable>
          <Text style={styles.section}>Recent entries</Text>
          {entryLoading && <ActivityIndicator color={theme.green} />}
          {!entryLoading && !entries.length && <Text style={styles.copy}>No entries yet.</Text>}
          {entries.map(entry => <EntryCard key={entry.id} entry={entry} />)}
        </>}
      </>}
    </ScrollView>
    <View style={styles.nav}>{tabs.map(item => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }}
      style={[styles.navItem, tab === item && styles.selected]} onPress={() => goTo(item)}>
      <Text style={styles.label}>{item}</Text>
    </Pressable>)}</View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.paper },
  header: { backgroundColor: theme.deep, padding: 20, gap: 6 },
  brand: { color: theme.pale, fontSize: 11, fontWeight: '700' },
  headerTitle: { color: theme.white, fontFamily: theme.headingFont, fontSize: 25, fontWeight: '400' },
  page: { padding: 20, gap: 12 },
  heading: { color: theme.ink, fontFamily: theme.headingFont, fontSize: 30, fontWeight: '400' },
  section: { color: theme.ink, fontSize: 20, fontWeight: '600' },
  label: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  copy: { color: theme.copy, fontSize: 15 },
  small: { color: theme.muted, fontSize: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  metrics: { flexDirection: 'row', gap: 8 },
  metric: { flex: 1, backgroundColor: theme.soft, borderRadius: 10, padding: 10 },
  number: { color: theme.ink, fontSize: 24, fontWeight: '600' },
  card: { backgroundColor: theme.white, padding: 14, borderRadius: 10, gap: 6 },
  input: { backgroundColor: theme.white, borderColor: theme.line, borderWidth: 1, borderRadius: 8, padding: 10, color: theme.ink },
  choice: { backgroundColor: theme.white, padding: 10, borderRadius: 8 },
  choiceText: { color: theme.copy, paddingVertical: 8 },
  selected: { backgroundColor: theme.soft },
  link: { color: theme.green, fontWeight: '600', paddingVertical: 6 },
  button: { backgroundColor: theme.green, padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: theme.white, fontWeight: '600' },
  nav: { flexDirection: 'row', padding: 10, gap: 8, backgroundColor: theme.white },
  navItem: { flex: 1, padding: 10, alignItems: 'center', borderRadius: 8 },
  error: { color: theme.error, backgroundColor: theme.errorBackground, padding: 10, borderRadius: 8 },
  notice: { color: '#245b49', backgroundColor: theme.soft, padding: 10, borderRadius: 8 },
});
