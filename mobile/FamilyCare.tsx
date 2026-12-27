import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import CareUpdates, { type CareEntry } from './CareUpdates';
import type { CareRequest } from './NurseCare';

type Resident = { id: string; firstName: string; lastName: string };

export default function FamilyCare({ request }: { request: CareRequest }) {
  const [residents, setResidents] = useState<Resident[]>([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void request<{ residents: Resident[] }>('/family/residents').then(data => {
      setResidents(data.residents);
      setSelected(data.residents[0]?.id ?? '');
    }).catch(e => setError(e instanceof Error ? e.message : 'Could not load linked residents.')).finally(() => setLoading(false));
  }, [request]);
  const load = useCallback(() => request<{ entries: CareEntry[] }>('/family/residents/' + encodeURIComponent(selected) + '/updates'), [request, selected]);
  return <View style={styles.page}>
    <ScrollView horizontal contentContainerStyle={styles.choices}>
      {residents.map(resident => <Pressable key={resident.id} accessibilityRole="button" onPress={() => setSelected(resident.id)}>
        <Text style={[styles.choice, selected === resident.id && styles.selected]}>{resident.firstName} {resident.lastName}</Text>
      </Pressable>)}
    </ScrollView>
    {loading && <ActivityIndicator color="#1e6a5c" />}
    {!!error && <Text accessibilityRole="alert">{error}</Text>}
    {!loading && !error && !residents.length && <Text style={styles.empty}>No linked residents to show.</Text>}
    {!!selected && <CareUpdates key={selected} load={load} />}
  </View>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f8f8f2' },
  choices: { padding: 12, gap: 8 },
  choice: { padding: 10, borderRadius: 8, color: '#405c50', backgroundColor: '#fff' },
  selected: { backgroundColor: '#dcebdc' },
  empty: { padding: 20, color: '#405c50' },
});
