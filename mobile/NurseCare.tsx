import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { EntryCard, type CareEntry } from './CareUpdates';
import NurseHealthcarePanel from './NurseHealthcarePanel';
import NurseDutyBoard from './NurseDutyBoard';
import { groupDuties, dutyGroups, type Duty } from './nurse-duty-utils';

export type CareRequest = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Resident = { id: string; firstName: string; lastName: string; room?: { number: string; wing: string } | null };
type Task = Duty;
type HelpRequest = { id: string; status: string; message?: string | null; resident: { firstName: string; lastName: string; room?: { number: string } | null } };
type Dashboard = { residents: Resident[]; tasks: Task[] };
type Tab = 'Overview' | 'Tasks' | 'Record' | 'Healthcare';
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
const tabs: Tab[] = ['Overview', 'Tasks', 'Record', 'Healthcare'];
const nameOf = (resident: { firstName: string; lastName: string }) => resident.firstName + ' ' + resident.lastName;
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';

export default function NurseCare({ request }: { request: CareRequest }) {
  const [tab, setTab] = useState<Tab>('Overview');
  const [residents, setResidents] = useState<Resident[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [help, setHelp] = useState<HelpRequest[]>([]);
  const [selected, setSelected] = useState('');
  const [focusedResident, setFocusedResident] = useState('');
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
      const [dashboard, assigned, assistance] = await Promise.all([
        request<Dashboard>('/nursing/dashboard'),
        request<{ residents: Resident[] }>('/healthcare/residents'),
        request<{ requests: HelpRequest[] }>('/nursing/assistance-requests'),
      ]);
      setResidents(assigned.residents); setTasks(dashboard.tasks); setHelp(assistance.requests);
    } catch (e) { setError(errorText(e)); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (busy) return;
    let active = true;
    const timer = setInterval(() => {
      void Promise.all([
        request<Dashboard>('/nursing/dashboard'),
        request<{ residents: Resident[] }>('/healthcare/residents'),
      ]).then(([dashboard, assigned]) => {
        if (active) { setTasks(dashboard.tasks); setResidents(assigned.residents); }
      }).catch(() => { /* The refresh control reports connection errors on demand. */ });
    }, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [request, busy]);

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
  function goTo(next: Tab) { setFocusedResident(''); setTab(next); setError(''); setMessage(''); }
  function openResidentCare(id: string) {
    setFocusedResident(id); setTab('Healthcare'); setError(''); setMessage('');
  }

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

  async function updateTask(id: string, status: 'IN_PROGRESS' | 'COMPLETED') {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await request<{ task: Task }>('/nursing/tasks/' + encodeURIComponent(id) + '/status', 'PATCH', { status });
      setTasks(old => status === 'COMPLETED' ? old.filter(task => task.id !== id) : old.map(task => task.id === id ? result.task : task));
      setMessage(status === 'COMPLETED' ? 'Duty completed.' : 'Duty started.');
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  const nextDuty = dutyGroups.flatMap(group => groupDuties(tasks)[group]).find(task => task.type === 'CARE_TASK');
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
      {loading && <ActivityIndicator color="#1e6a5c" />}
      {tab === 'Overview' && <>
        <Text style={styles.heading}>Today’s care</Text>
        <Text style={styles.copy}>Your care tasks and requests at a glance.</Text>
        <View style={styles.metrics}>
          {[['Assigned residents', residents.length], ['Open tasks', tasks.filter(t => t.type === 'CARE_TASK').length], ['Help requests', help.length]].map(([label, count]) =>
            <View key={String(label)} style={styles.metric}><Text style={styles.number}>{count}</Text><Text style={styles.small}>{label}</Text></View>)}
        </View>
        <View style={styles.row}><Text style={styles.section}>Next assigned duty</Text>
          <Pressable onPress={() => goTo('Tasks')}><Text style={styles.link}>View duties</Text></Pressable></View>
        {nextDuty ? <View style={styles.card}><Text style={styles.label}>{nextDuty.title}</Text>
          {!!nextDuty.resident && <Text style={styles.copy}>{nameOf(nextDuty.resident)}</Text>}
          <Text style={styles.small}>{nextDuty.dueAt ? new Date(nextDuty.dueAt).toLocaleString() : 'No due time'}{nextDuty.shift ? ' · ' + nextDuty.shift : ''}</Text>
          {nextDuty.resident && <Pressable accessibilityRole="button" onPress={() => openResidentCare(nextDuty.resident!.id)}>
            <Text style={styles.link}>Open resident care</Text></Pressable>}
        </View> : !loading && <Text style={styles.copy}>No open care duties assigned.</Text>}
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
        <Pressable style={styles.button} onPress={() => goTo('Healthcare')}><Text style={styles.buttonText}>Vitals, medication and care plans</Text></Pressable>
      </>}
      {tab === 'Tasks' && <NurseDutyBoard duties={tasks} busy={busy || loading}
        onUpdate={(id, status) => void updateTask(id, status)} onRefresh={() => void refresh()}
        onOpenResident={openResidentCare} />}
      {tab === 'Healthcare' && <NurseHealthcarePanel key={focusedResident || 'all'} request={request} preferredResidentId={focusedResident} />}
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
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save care entry</Text>}
          </Pressable>
          <Text style={styles.section}>Recent entries</Text>
          {entryLoading && <ActivityIndicator color="#1e6a5c" />}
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
  screen: { flex: 1, backgroundColor: '#f8f8f2' },
  header: { backgroundColor: '#173f37', padding: 20, gap: 6 },
  brand: { color: '#dcebba', fontSize: 11, fontWeight: '700' },
  headerTitle: { color: '#fff', fontSize: 22, fontWeight: '600' },
  page: { padding: 20, gap: 12 },
  heading: { color: '#193c35', fontSize: 28, fontWeight: '600' },
  section: { color: '#193c35', fontSize: 20, fontWeight: '600' },
  label: { color: '#193c35', fontSize: 15, fontWeight: '600' },
  copy: { color: '#405c50', fontSize: 15 },
  small: { color: '#657a70', fontSize: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  metrics: { flexDirection: 'row', gap: 8 },
  metric: { flex: 1, backgroundColor: '#e5efe3', borderRadius: 10, padding: 10 },
  number: { color: '#193c35', fontSize: 24, fontWeight: '600' },
  card: { backgroundColor: '#fff', padding: 14, borderRadius: 10, gap: 6 },
  input: { backgroundColor: '#fff', borderColor: '#dce5dc', borderWidth: 1, borderRadius: 8, padding: 10, color: '#193c35' },
  choice: { backgroundColor: '#fff', padding: 10, borderRadius: 8 },
  choiceText: { color: '#405c50', paddingVertical: 8 },
  selected: { backgroundColor: '#dcebdc' },
  link: { color: '#1e6a5c', fontWeight: '600', paddingVertical: 6 },
  button: { backgroundColor: '#1e6a5c', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
  nav: { flexDirection: 'row', padding: 10, gap: 8, backgroundColor: '#fff' },
  navItem: { flex: 1, padding: 10, alignItems: 'center', borderRadius: 8 },
  error: { color: '#9b5145', backgroundColor: '#f9e9e5', padding: 10, borderRadius: 8 },
  notice: { color: '#245b49', backgroundColor: '#e5efe3', padding: 10, borderRadius: 8 },
});
