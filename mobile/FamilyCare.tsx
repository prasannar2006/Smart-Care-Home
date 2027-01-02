import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EntryCard, type CareEntry } from './CareUpdates';
import CareNotifications from './CareNotifications';
import type { CareRequest } from './NurseCare';

type Resident = { id: string; firstName: string; lastName: string };
type Page = 'Overview' | 'Daily updates' | 'Notifications';
const pages: Page[] = ['Overview', 'Daily updates', 'Notifications'];

export default function FamilyCare({ request }: { request: CareRequest }) {
  const [residents, setResidents] = useState<Resident[]>([]);
  const [selected, setSelected] = useState('');
  const [page, setPage] = useState<Page>('Overview');
  const [entries, setEntries] = useState<CareEntry[]>([]);
  const [loadingResidents, setLoadingResidents] = useState(true);
  const [loadingUpdates, setLoadingUpdates] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const resident = residents.find(item => item.id === selected);

  const loadResidents = useCallback(async () => {
    setLoadingResidents(true); setError('');
    try {
      const result = await request<{ residents: Resident[] }>('/family/residents');
      setResidents(result.residents);
      setSelected(old => result.residents.some(item => item.id === old) ? old : result.residents[0]?.id || '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load linked residents.'); }
    finally { setLoadingResidents(false); }
  }, [request]);
  useEffect(() => { void loadResidents(); }, [loadResidents]);

  useEffect(() => {
    let active = true;
    setEntries([]);
    if (!selected) { setLoadingUpdates(false); return () => { active = false; }; }
    setLoadingUpdates(true); setError('');
    void request<{ entries: CareEntry[] }>('/family/residents/' + encodeURIComponent(selected) + '/updates')
      .then(result => { if (active) setEntries(result.entries); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load care updates.'); })
      .finally(() => { if (active) setLoadingUpdates(false); });
    return () => { active = false; };
  }, [request, selected, refreshKey]);

  function refresh() {
    void loadResidents();
    setRefreshKey(old => old + 1);
  }

  return <View style={styles.screen}>
    <View style={styles.header}>
      <Text style={styles.brand}>♥  SMART CARE HOME</Text>
      <Text style={styles.headerTitle}>Family care space</Text>
      <Text style={styles.headerCopy}>Follow the care updates shared with your family.</Text>
    </View>
    {page === 'Notifications' ? <CareNotifications request={request} /> :
      <ScrollView contentContainerStyle={styles.content}>
        {loadingResidents && <ActivityIndicator color="#216c5d" />}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {!loadingResidents && !residents.length && <Text style={styles.copy}>No linked residents to show.</Text>}
        {!!residents.length && <>
          <Text style={styles.label}>Choose a resident</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>
            {residents.map(item => <Pressable key={item.id} accessibilityRole="button"
              accessibilityState={{ selected: selected === item.id }} onPress={() => setSelected(item.id)}
              style={[styles.choice, selected === item.id && styles.selected]}>
              <Text style={styles.label}>{item.firstName} {item.lastName}</Text>
            </Pressable>)}
          </ScrollView>
        </>}
        {resident && <>
          <View style={styles.card}>
            <Text style={styles.eyebrow}>RESIDENT</Text>
            <Text style={styles.heading}>{resident.firstName} {resident.lastName}</Text>
            <Text style={styles.copy}>Care information shared by the care team</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.section}>{page === 'Overview' ? 'Recent updates' : 'Daily updates'}</Text>
            <Pressable accessibilityRole="button" onPress={refresh}><Text style={styles.link}>Refresh</Text></Pressable>
          </View>
          {loadingUpdates && <ActivityIndicator color="#216c5d" />}
          {!loadingUpdates && !error && !entries.length && <Text style={styles.copy}>No shared updates yet.</Text>}
          {(page === 'Overview' ? entries.slice(0, 3) : entries).map(entry => <EntryCard key={entry.id} entry={entry} />)}
          {page === 'Overview' && !!entries.length && <Pressable style={styles.button} onPress={() => setPage('Daily updates')}>
            <Text style={styles.buttonText}>View daily updates</Text>
          </Pressable>}
        </>}
      </ScrollView>}
    <View style={styles.nav}>{pages.map(item => <Pressable key={item} accessibilityRole="tab"
      accessibilityState={{ selected: page === item }} onPress={() => setPage(item)}
      style={[styles.navItem, page === item && styles.selected]}>
      <Text style={styles.label}>{item}</Text>
    </Pressable>)}</View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8f8f2' },
  header: { backgroundColor: '#173f37', padding: 20, gap: 6 },
  brand: { color: '#dcebba', fontSize: 11, fontWeight: '700' },
  headerTitle: { color: '#fff', fontSize: 25, fontWeight: '600' },
  heading: { color: '#193c35', fontSize: 25, fontWeight: '600' },
  headerCopy: { color: '#dcebdc', fontSize: 15 },
  content: { padding: 20, gap: 12 },
  choices: { gap: 8 },
  choice: { backgroundColor: '#fff', borderRadius: 9, padding: 12, borderWidth: 1, borderColor: '#dce5dc' },
  selected: { backgroundColor: '#dcebdc', borderColor: '#216c5d' },
  card: { backgroundColor: '#e5efe3', borderRadius: 12, padding: 16, gap: 6 },
  eyebrow: { color: '#216c5d', fontSize: 11, fontWeight: '700' },
  label: { color: '#193c35', fontSize: 14, fontWeight: '600' },
  copy: { color: '#405c50', fontSize: 15, lineHeight: 21 },
  section: { color: '#193c35', fontSize: 20, fontWeight: '600' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: '#216c5d', fontWeight: '600', padding: 8 },
  button: { backgroundColor: '#216c5d', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
  nav: { flexDirection: 'row', padding: 10, gap: 6, backgroundColor: '#fff' },
  navItem: { flex: 1, padding: 10, borderRadius: 8, alignItems: 'center' },
  error: { color: '#9b5145', backgroundColor: '#f9e9e5', padding: 10, borderRadius: 8 },
});
