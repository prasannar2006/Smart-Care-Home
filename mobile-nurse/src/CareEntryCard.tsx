import { StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

export type CareEntry = {
  id: string; activity: string; note: string | null; createdAt: string;
  systolic: number | null; diastolic: number | null; pulse: number | null;
  temperature: number | null; oxygen: number | null;
};

export function EntryCard({ entry }: { entry: CareEntry }) {
  const vitals = [
    entry.systolic != null && entry.diastolic != null ? 'Blood pressure ' + entry.systolic + '/' + entry.diastolic + ' mmHg' : '',
    entry.pulse != null ? 'Pulse ' + entry.pulse + ' bpm' : '',
    entry.temperature != null ? 'Temperature ' + entry.temperature + ' °C' : '',
    entry.oxygen != null ? 'Oxygen ' + entry.oxygen + '%' : '',
  ].filter(Boolean);
  return <View style={styles.card}>
    <Text style={styles.title}>{entry.activity}</Text>
    <Text style={styles.muted}>{new Date(entry.createdAt).toLocaleString()}</Text>
    {!!entry.note && <Text style={styles.copy}>{entry.note}</Text>}
    {vitals.map(vital => <Text key={vital} style={styles.copy}>{vital}</Text>)}
  </View>;
}
const styles = StyleSheet.create({
  card: { padding: 16, gap: 6, backgroundColor: theme.white, borderColor: theme.line, borderWidth: 1, borderRadius: 12 },
  title: { color: theme.ink, fontSize: 18, fontWeight: '600' },
  muted: { color: theme.muted, fontSize: 12 },
  copy: { color: theme.copy, fontSize: 15 },
});
