import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { EntryCard, type CareEntry } from './CareUpdates';

export type CareRequest = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Resident = { id: string; firstName: string; lastName: string };
type Task = { id: string; title: string; status: string; type: string; resident?: Resident | null };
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

export default function NurseCare({ request }: { request: CareRequest }) {
  const [residents, setResidents] = useState<Resident[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selected, setSelected] = useState('');
  const [entries, setEntries] = useState<CareEntry[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    const data = await request<{ residents: Resident[]; tasks: Task[] }>('/nursing/dashboard');
    setResidents(data.residents); setTasks(data.tasks);
  }, [request]);
  const loadEntries = useCallback(async () => {
    if (!selected) { setEntries([]); return; }
    const data = await request<{ entries: CareEntry[] }>('/nursing/care-observations?residentId=' + encodeURIComponent(selected));
    setEntries(data.entries);
  }, [request, selected]);
  useEffect(() => {
    setLoading(true);
    void load().catch(e => setMessage(String(e.message || e))).finally(() => setLoading(false));
  }, [load]);
  useEffect(() => { void loadEntries().catch(e => setMessage(String(e.message || e))); }, [loadEntries]);
  async function save() {
    setMessage('');
    if (!selected || !form.activity.trim()) { setMessage('Choose a resident and enter an activity.'); return; }
    const data: Record<string, unknown> = { residentId: selected, activity: form.activity.trim(), note: form.note.trim(), shared };
    for (const field of fields.filter(item => item.numeric)) {
      const value = form[field.key].trim();
      if (value) {
        const number = Number(value);
        if (!Number.isFinite(number) || number <= 0) { setMessage('Enter a positive number for ' + field.label + '.'); return; }
        if (field.key !== 'temperature' && !Number.isInteger(number)) {
          setMessage('Enter a whole number for ' + field.label + '.'); return;
        }
        if (field.key === 'oxygen' && number > 100) { setMessage('Oxygen must be 100% or less.'); return; }
        data[field.key] = number;
      }
    }
    if (!!form.systolic !== !!form.diastolic) { setMessage('Enter both blood pressure values.'); return; }
    setBusy(true);
    try {
      await request('/nursing/care-observations', 'POST', data);
      setForm(emptyForm); setShared(false); setMessage('Care entry saved.'); await loadEntries();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save the entry.'); }
    finally { setBusy(false); }
  }
  async function completeTask(id: string) {
    setBusy(true); setMessage('');
    try { await request('/nursing/tasks/' + encodeURIComponent(id) + '/status', 'PATCH', { status: 'COMPLETED' }); await load(); setMessage('Task completed.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not update the task.'); }
    finally { setBusy(false); }
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <Text style={styles.heading}>Nursing care</Text>
    {loading && <ActivityIndicator color="#1e6a5c" />}
    <Text style={styles.label}>Assigned tasks</Text>
    {!loading && !tasks.length && <Text style={styles.copy}>No open tasks assigned.</Text>}
    {tasks.map(task => <View key={task.id} style={styles.card}>
      <Text style={styles.label}>{task.title}</Text>
      {task.resident && <Text style={styles.copy}>{task.resident.firstName} {task.resident.lastName}</Text>}
      {task.type === 'CARE_TASK' && task.status !== 'COMPLETED' && <Pressable disabled={busy} onPress={() => completeTask(task.id)}><Text style={styles.link}>Mark complete</Text></Pressable>}
    </View>)}
    <Text style={styles.heading}>Record daily care</Text>
    <Text style={styles.label}>Select resident</Text>
    {residents.map(resident => <Pressable key={resident.id} accessibilityRole="button" onPress={() => { if (selected !== resident.id) { setSelected(resident.id); setEntries([]); setForm(emptyForm); setShared(false); setMessage(''); } }}>
      <Text style={[styles.choice, selected === resident.id && styles.selected]}>{resident.firstName} {resident.lastName}</Text>
    </Pressable>)}
    {!!selected && <>
      {fields.map(field => <View key={field.key}><Text style={styles.label}>{field.label}</Text>
        <TextInput style={styles.input} value={form[field.key]} onChangeText={value => setForm(old => ({ ...old, [field.key]: value }))}
          keyboardType={field.numeric ? 'decimal-pad' : 'default'} multiline={field.key === 'note'} />
      </View>)}
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: shared }} onPress={() => setShared(!shared)}>
        <Text style={styles.choice}>{shared ? '☑' : '☐'} Share this entry with the resident</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={save}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save care entry</Text>}
      </Pressable>
      <Text style={styles.label}>Recent entries</Text>
      {entries.map(entry => <EntryCard key={entry.id} entry={entry} />)}
    </>}
    {!!message && <Text accessibilityRole="alert" style={styles.copy}>{message}</Text>}
  </ScrollView>;
}
const styles = StyleSheet.create({
  page: { padding: 20, gap: 12, backgroundColor: '#f8f8f2' },
  heading: { color: '#193c35', fontSize: 26, fontWeight: '600' },
  label: { color: '#193c35', fontSize: 15, fontWeight: '600' },
  copy: { color: '#405c50', fontSize: 15 },
  card: { backgroundColor: '#fff', padding: 14, borderRadius: 10, gap: 6 },
  input: { backgroundColor: '#fff', borderColor: '#dce5dc', borderWidth: 1, borderRadius: 8, padding: 10 },
  choice: { padding: 10, color: '#405c50', backgroundColor: '#fff', borderRadius: 8 },
  selected: { backgroundColor: '#dcebdc', color: '#193c35' },
  link: { color: '#1e6a5c', fontWeight: '600', paddingVertical: 6 },
  button: { backgroundColor: '#1e6a5c', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
});
