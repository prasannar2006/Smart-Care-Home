import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dutyGroups, groupDuties, type Duty } from './nurse-duty-utils';

type Props = {
  duties: Duty[];
  busy: boolean;
  onUpdate: (id: string, status: 'IN_PROGRESS' | 'COMPLETED') => void;
  onRefresh: () => void;
  onOpenResident: (id: string) => void;
};

export default function NurseDutyBoard({ duties, busy, onUpdate, onRefresh, onOpenResident }: Props) {
  const groups = groupDuties(duties);
  return <View style={styles.page}>
    <View style={styles.row}><Text style={styles.heading}>Assigned duties</Text>
      <Pressable accessibilityRole="button" onPress={onRefresh} disabled={busy}><Text style={styles.link}>Refresh</Text></Pressable>
    </View>
    <Text style={styles.copy}>Your scheduled care work, grouped by due time.</Text>
    {!dutyGroups.some(group => groups[group].length > 0) && <View style={styles.card}>
      <Text style={styles.title}>No open duties</Text><Text style={styles.copy}>Refresh to check for new assignments.</Text>
    </View>}
    {dutyGroups.map(group => groups[group].length > 0 && <View key={group} style={styles.page}>
      <Text style={styles.group}>{group} · {groups[group].length}</Text>
      {groups[group].map(duty => <View key={duty.id} style={styles.card}>
        <Text style={styles.badge}>{duty.status.replaceAll('_', ' ')}{duty.shift ? ' · ' + duty.shift : ''}</Text>
        <Text style={styles.title}>{duty.title}</Text>
        {!!duty.resident && <Text style={styles.copy}>{duty.resident.firstName} {duty.resident.lastName}
          {duty.resident.room?.number ? ' · Room ' + duty.resident.room.number : ''}</Text>}
        {!!duty.dueAt && <Text style={styles.copy}>Due {new Date(duty.dueAt).toLocaleString()}</Text>}
        {!!duty.details && <Text style={styles.copy}>{duty.details}</Text>}
        {duty.type === 'CARE_TASK' ? <View style={styles.actions}>
          {duty.resident && <Pressable accessibilityRole="button" disabled={busy} style={styles.secondary}
            onPress={() => onOpenResident(duty.resident!.id)}><Text style={styles.secondaryText}>Open resident care</Text></Pressable>}
          {duty.status === 'UPCOMING' && <Pressable accessibilityRole="button" disabled={busy}
            style={[styles.secondary, busy && styles.disabled]} onPress={() => onUpdate(duty.id, 'IN_PROGRESS')}>
            <Text style={styles.secondaryText}>Start duty</Text></Pressable>}
          <Pressable accessibilityRole="button" disabled={busy} style={[styles.primary, busy && styles.disabled]}
            onPress={() => onUpdate(duty.id, 'COMPLETED')}><Text style={styles.primaryText}>Mark complete</Text></Pressable>
        </View> : <Text style={styles.copy}>Handover or scheduled information</Text>}
      </View>)}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  page: { gap: 10 }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heading: { color: '#193c35', fontSize: 28, fontWeight: '600' }, group: { color: '#193c35', fontSize: 19, fontWeight: '600' },
  card: { backgroundColor: '#fff', padding: 14, borderRadius: 10, borderColor: '#dce5dc', borderWidth: 1, gap: 7 },
  title: { color: '#193c35', fontSize: 17, fontWeight: '600' }, copy: { color: '#405c50', fontSize: 14, lineHeight: 20 },
  badge: { color: '#216c5d', fontSize: 12, fontWeight: '700' }, link: { color: '#216c5d', fontWeight: '600', padding: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  primary: { backgroundColor: '#216c5d', borderRadius: 8, padding: 10 }, primaryText: { color: '#fff', fontWeight: '600' },
  secondary: { borderColor: '#216c5d', borderWidth: 1, borderRadius: 8, padding: 10 }, secondaryText: { color: '#216c5d', fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
