import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

export type CareEntry = {
  id: string; activity: string; note: string | null; createdAt: string;
  systolic: number | null; diastolic: number | null; pulse: number | null;
  temperature: number | null; oxygen: number | null;
};

export function EntryCard({ entry }: { entry: CareEntry }) {
  const vitals = [
    entry.systolic && entry.diastolic ? `Blood pressure ${entry.systolic}/${entry.diastolic} mmHg` : '',
    entry.pulse ? `Pulse ${entry.pulse} bpm` : '',
    entry.temperature ? `Temperature ${entry.temperature} °C` : '',
    entry.oxygen ? `Oxygen ${entry.oxygen}%` : '',
  ].filter(Boolean);
  return <View style={styles.card}>
    <Text style={styles.title}>{entry.activity}</Text>
    <Text style={styles.muted}>{new Date(entry.createdAt).toLocaleString()}</Text>
    {!!entry.note && <Text style={styles.copy}>{entry.note}</Text>}
    {vitals.map(vital => <Text key={vital} style={styles.copy}>{vital}</Text>)}
  </View>;
}

export default function CareUpdates({ load }: { load: () => Promise<{ entries: CareEntry[] }> }) {
  const [entries, setEntries] = useState<CareEntry[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setBusy(true); setError('');
    try { setEntries((await load()).entries); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load updates.'); }
    finally { setBusy(false); }
  }, [load]);
  useEffect(() => { void refresh(); }, [refresh]);
  return <ScrollView contentContainerStyle={styles.page}>
    <Text style={styles.eyebrow}>YOUR CARE SPACE</Text>
    <Text style={styles.heading}>Daily care updates</Text>
    <Text style={styles.copy}>Updates shared by your care team appear here.</Text>
    <Pressable accessibilityRole="button" onPress={refresh}><Text style={styles.link}>Refresh updates</Text></Pressable>
    {busy && <ActivityIndicator color="#1e6a5c" />}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!busy && !error && !entries.length && <Text style={styles.copy}>No shared updates yet.</Text>}
    {entries.map(entry => <EntryCard key={entry.id} entry={entry} />)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 12, backgroundColor: '#f8f8f2' },
  card: { padding: 16, gap: 6, backgroundColor: '#fff', borderColor: '#dce5dc', borderWidth: 1, borderRadius: 12 },
  title: { color: '#193c35', fontSize: 18, fontWeight: '600' },
  heading: { color: '#193c35', fontSize: 28, fontWeight: '600' },
  eyebrow: { color: '#1e6a5c', fontSize: 12, fontWeight: '700' },
  copy: { color: '#405c50', fontSize: 15 },
  muted: { color: '#718379', fontSize: 12 },
  link: { color: '#1e6a5c', fontWeight: '600', paddingVertical: 6 },
  error: { color: '#9b5145' },
});
