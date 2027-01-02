import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { CareRequest } from './NurseCare';

type Resident = { id: string; firstName: string; lastName: string; room?: { number: string } | null };
type Vital = { id: string; createdAt: string; systolic?: number; diastolic?: number; pulse?: number; temperature?: number; oxygen?: number };
type Medication = { id: string; name: string; dose: string; frequency: string; status: string; scheduledTimes: string[];
  administrations: { scheduledAt: string; outcome: string }[] };
type Plan = { id: string; title: string; goals: string; actions: string; status: string; notes: { id: string; note: string }[] };
type Incident = { id: string; category: string; description: string; occurredAt: string; status: string };
type History = { observations: Vital[]; medications: Medication[]; plans: Plan[]; incidents: Incident[] };
type Section = 'Vitals' | 'Medication' | 'Care plans' | 'Incidents';
const sections: Section[] = ['Vitals', 'Medication', 'Care plans', 'Incidents'];
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'Could not load care information.';
const dateLabel = (date: string) => new Date(date).toLocaleString();
const emptyVitals = { systolic: '', diastolic: '', pulse: '', temperature: '', oxygen: '', note: '' };

export default function NurseHealthcarePanel({ request, preferredResidentId = '' }: { request: CareRequest; preferredResidentId?: string }) {
  const [residents, setResidents] = useState<Resident[]>([]);
  const [residentId, setResidentId] = useState('');
  const [section, setSection] = useState<Section>('Vitals');
  const [history, setHistory] = useState<History | null>(null);
  const [vitals, setVitals] = useState(emptyVitals);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [editingPlan, setEditingPlan] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const latestLoad = useRef(0);

  useEffect(() => {
    let active = true;
    request<{ residents: Resident[] }>('/healthcare/residents').then(result => {
      if (active) {
        setResidents(result.residents);
        if (preferredResidentId && !result.residents.some(r => r.id === preferredResidentId)) {
          setResidentId('');
          setError('This resident is no longer in your assigned care list. Refresh your duties.');
        } else {
          setResidentId(preferredResidentId || result.residents[0]?.id || '');
        }
      }
    }).catch(e => { if (active) setError(messageOf(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request, preferredResidentId]);

  const load = useCallback(async () => {
    if (!residentId) return;
    const current = ++latestLoad.current;
    setLoading(true); setHistory(null);
    try {
      const result = await request<History>('/healthcare/residents/' + encodeURIComponent(residentId));
      if (current === latestLoad.current) setHistory(result);
    }
    catch (e) { if (current === latestLoad.current) setError(messageOf(e)); }
    finally { if (current === latestLoad.current) setLoading(false); }
  }, [request, residentId]);
  useEffect(() => { void load(); }, [load]);

  function selectResident(id: string) {
    if (busy || id === residentId) return;
    ++latestLoad.current;
    setHistory(null); setResidentId(id); setVitals(emptyVitals); setNote(''); setEditingPlan('');
    setCategory(''); setDescription(''); setError(''); setNotice('');
  }
  async function save(path: string, body: unknown) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/healthcare' + path, 'POST', body);
      setVitals(emptyVitals); setCategory(''); setDescription(''); setNote(''); setEditingPlan('');
      setNotice('Entry saved.'); await load();
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }
  function saveVitals() {
    const values: Record<string, unknown> = { residentId, note: vitals.note.trim() || undefined };
    let count = 0;
    for (const key of ['systolic', 'diastolic', 'pulse', 'temperature', 'oxygen'] as const) {
      if (!vitals[key].trim()) continue;
      const value = Number(vitals[key]);
      const min = key === 'temperature' ? 20 : 1;
      const max = key === 'temperature' ? 50 : key === 'oxygen' ? 100 : 350;
      if (!Number.isFinite(value) || value < min || value > max || (key !== 'temperature' && !Number.isInteger(value))) {
        setError('Check the ' + key + ' value.'); return;
      }
      values[key] = value; count++;
    }
    if (!count || Boolean(vitals.systolic.trim()) !== Boolean(vitals.diastolic.trim())) {
      setError('Enter a vital sign and both blood pressure values if using blood pressure.'); return;
    }
    void save('/vitals', values);
  }
  return <View style={styles.container}>
    <Text style={styles.heading}>Healthcare records</Text>
    <Text style={styles.copy}>Select an assigned resident to review and record care.</Text>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!!notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
    {loading && <ActivityIndicator color="#216c5d" />}
    {!loading && !residents.length && <Text style={styles.copy}>No assigned residents found.</Text>}
    {residents.map(r => <Pressable key={r.id} disabled={busy} onPress={() => selectResident(r.id)}
      style={[styles.card, r.id === residentId && styles.selected]}>
      <Text style={styles.label}>{r.firstName} {r.lastName}</Text>
      <Text style={styles.copy}>{r.room ? 'Room ' + r.room.number : 'Room unassigned'}</Text>
    </Pressable>)}
    {!!residentId && <>
      <View style={styles.tabs}>{sections.map(item => <Pressable key={item} disabled={busy} onPress={() => {
        setSection(item); setError(''); setNotice(''); setEditingPlan(''); setNote('');
      }} style={[styles.tab, section === item && styles.selected]}><Text style={styles.label}>{item}</Text></Pressable>)}</View>
      {history && section === 'Vitals' && <>
        <Text style={styles.heading}>Vital signs</Text>
        {([['systolic', 'Systolic (mmHg)'], ['diastolic', 'Diastolic (mmHg)'], ['pulse', 'Pulse (bpm)'], ['temperature', 'Temperature (°C)'], ['oxygen', 'Oxygen (%)']] as const).map(([key, label]) =>
          <View key={key}><Text style={styles.label}>{label}</Text><TextInput style={styles.input} keyboardType="decimal-pad"
            value={vitals[key]} onChangeText={value => setVitals(old => ({ ...old, [key]: value }))} /></View>)}
        <Text style={styles.label}>Note</Text><TextInput style={styles.input} value={vitals.note} onChangeText={value => setVitals(old => ({ ...old, note: value }))} />
        <Action label="Save vital signs" busy={busy} onPress={saveVitals} />
        {history.observations.map(v => <View key={v.id} style={styles.card}><Text style={styles.label}>{dateLabel(v.createdAt)}</Text>
          <Text style={styles.copy}>{[v.systolic && v.diastolic ? 'BP ' + v.systolic + '/' + v.diastolic : '', v.pulse ? 'Pulse ' + v.pulse : '',
            v.temperature ? v.temperature + ' °C' : '', v.oxygen ? 'Oxygen ' + v.oxygen + '%' : ''].filter(Boolean).join(' · ')}</Text></View>)}
      </>}
      {history && section === 'Medication' && <>
        <Text style={styles.heading}>Medication schedule</Text>
        {!history.medications.length && <Text style={styles.copy}>No medication orders.</Text>}
        {history.medications.map(m => <View key={m.id} style={styles.card}>
          <Text style={styles.label}>{m.name} · {m.dose}</Text><Text style={styles.copy}>{m.frequency} · {m.status}</Text>
          {m.scheduledTimes.map(time => {
            const outcome = m.administrations.find(a => new Date(a.scheduledAt).getTime() === new Date(time).getTime());
            return <View key={time}><Text style={styles.copy}>{dateLabel(time)} · {outcome?.outcome || 'Pending'}</Text>
              {!outcome && m.status === 'ACTIVE' && <View style={styles.tabs}>
                {(['GIVEN', 'DECLINED', 'NOT_GIVEN'] as const).map(value => <Action key={value} label={value === 'NOT_GIVEN' ? 'Missed / not given' : value === 'DECLINED' ? 'Refused' : 'Given'}
                  busy={busy} onPress={() => void save('/medications/' + m.id + '/administrations', { scheduledAt: time, outcome: value })} />)}
              </View>}</View>;
          })}
        </View>)}
      </>}
      {history && section === 'Care plans' && <>
        <Text style={styles.heading}>Care plans</Text>
        {!history.plans.length && <Text style={styles.copy}>No care plans.</Text>}
        {history.plans.map(p => <View key={p.id} style={styles.card}><Text style={styles.label}>{p.title} · {p.status}</Text>
          <Text style={styles.copy}>Goals: {p.goals}</Text><Text style={styles.copy}>Actions: {p.actions}</Text>
          {p.notes.map(n => <Text key={n.id} style={styles.copy}>{n.note}</Text>)}
          {editingPlan === p.id ? <><TextInput style={styles.input} placeholder="Progress note" value={note} onChangeText={setNote} />
            <Action label="Save progress" busy={busy || !note.trim()} onPress={() => void save('/plans/' + p.id + '/notes', { note: note.trim() })} /></> :
            <Action label="Add progress" busy={busy} onPress={() => { setEditingPlan(p.id); setNote(''); }} />}
        </View>)}
      </>}
      {history && section === 'Incidents' && <>
        <Text style={styles.heading}>Incidents</Text>
        <TextInput style={styles.input} placeholder="Category" value={category} onChangeText={setCategory} />
        <TextInput style={styles.input} placeholder="Describe the incident" multiline value={description} onChangeText={setDescription} />
        <Action label="Report incident now" busy={busy || !category.trim() || !description.trim()} onPress={() =>
          void save('/incidents', { residentId, category: category.trim(), description: description.trim(), occurredAt: new Date().toISOString() })} />
        {history.incidents.map(i => <View key={i.id} style={styles.card}><Text style={styles.label}>{i.category} · {i.status}</Text>
          <Text style={styles.copy}>{dateLabel(i.occurredAt)}</Text><Text style={styles.copy}>{i.description}</Text></View>)}
      </>}
    </>}
  </View>;
}

function Action({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={[styles.action, busy && styles.disabled]}>
    <Text style={styles.actionText}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  container: { gap: 10, paddingBottom: 16 }, heading: { fontSize: 23, color: '#193c35', fontWeight: '600' },
  label: { color: '#193c35', fontSize: 15, fontWeight: '600' }, copy: { color: '#405c50', fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: '#ffffff', borderColor: '#dce5dc', borderWidth: 1, borderRadius: 10, padding: 12, gap: 6 },
  selected: { backgroundColor: '#e5efe3', borderColor: '#216c5d' }, tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tab: { padding: 8, borderRadius: 8, borderWidth: 1, borderColor: '#dce5dc' },
  input: { borderWidth: 1, borderColor: '#dce5dc', borderRadius: 8, backgroundColor: '#fff', color: '#193c35', padding: 10 },
  action: { backgroundColor: '#216c5d', padding: 10, borderRadius: 8, alignItems: 'center' },
  actionText: { color: '#fff', fontWeight: '600' }, disabled: { opacity: 0.5 },
  error: { color: '#9b5145', backgroundColor: '#f9e9e5', padding: 10, borderRadius: 8 },
  notice: { color: '#216c5d', backgroundColor: '#e5efe3', padding: 10, borderRadius: 8 },
});
