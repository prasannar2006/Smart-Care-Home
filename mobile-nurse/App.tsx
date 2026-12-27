import { useMemo, useState } from 'react';
import { Pressable, SafeAreaView, StatusBar, StyleSheet, Text, View } from 'react-native';
import NurseDashboard from './src/NurseDashboard';
import NurseSignInPreview from './src/NurseSignInPreview';
import { createDemoCareRequest } from './src/demoCareStore';
import type { DemoShift } from './src/demoShifts';
import { theme } from './src/theme';

export default function App() {
  const [shift, setShift] = useState<DemoShift | null>(null);
  const request = useMemo(() => shift ? createDemoCareRequest(shift) : null, [shift]);
  return <SafeAreaView style={styles.screen}>
    <StatusBar barStyle="light-content" />
    {shift && request ? <>
      <View style={styles.banner}>
        <Text style={styles.bannerText}>{shift.name} · {shift.label}</Text>
        <Pressable accessibilityRole="button" onPress={() => setShift(null)}>
          <Text style={styles.back}>Back to sign in</Text>
        </Pressable>
      </View>
      <NurseDashboard request={request} nurseName={shift.name} shiftLabel={shift.label + ' · ' + shift.hours} />
    </> : <NurseSignInPreview onContinue={setShift} />}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.deep },
  banner: { backgroundColor: theme.pale, padding: 7, alignItems: 'center', gap: 3 },
  bannerText: { color: theme.ink, fontSize: 12, fontWeight: '600' },
  back: { color: theme.green, fontSize: 13, fontWeight: '700' },
});
