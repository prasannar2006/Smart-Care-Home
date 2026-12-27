import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CareRequest } from './NurseCare';

type Notification = { id: string; title: string; message: string; readAt: string | null; createdAt: string };

export default function CareNotifications({ request }: { request: CareRequest }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setItems((await request<{ notifications: Notification[] }>('/notifications')).notifications); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load notifications.'); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { void load(); }, [load]);

  async function markRead(id: string) {
    setBusy(id); setError('');
    try {
      await request('/notifications/' + encodeURIComponent(id) + '/read', 'PATCH');
      setItems(old => old.map(item => item.id === id ? { ...item, readAt: new Date().toISOString() } : item));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not mark notification read.'); }
    finally { setBusy(''); }
  }

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <View style={styles.header}><Text style={styles.title}>Notifications</Text>
      <Pressable onPress={() => void load()}><Text style={styles.link}>Refresh</Text></Pressable></View>
    {loading && <ActivityIndicator color="#216c5d" />}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!loading && !items.length && <Text style={styles.copy}>No notifications yet.</Text>}
    {items.map(item => <View key={item.id} style={styles.card}>
      <Text style={styles.badge}>{item.readAt ? 'Read' : 'Unread'}</Text>
      <Text style={styles.label}>{item.title}</Text><Text style={styles.copy}>{item.message}</Text>
      <Text style={styles.copy}>{new Date(item.createdAt).toLocaleString()}</Text>
      {!item.readAt && <Pressable disabled={!!busy} onPress={() => void markRead(item.id)}><Text style={styles.link}>Mark as read</Text></Pressable>}
    </View>)}
  </ScrollView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f8f8f2' }, content: { padding: 20, gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 26, color: '#193c35', fontWeight: '600' }, label: { fontSize: 17, color: '#193c35', fontWeight: '600' },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dce5dc', borderRadius: 10, padding: 14, gap: 6 },
  copy: { fontSize: 14, color: '#405c50' }, badge: { color: '#216c5d', fontWeight: '600' },
  link: { color: '#216c5d', fontWeight: '600', paddingVertical: 8 }, error: { color: '#9b5145' },
});
