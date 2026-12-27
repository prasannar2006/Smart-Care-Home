import { useState } from 'react';
import { Pressable, SafeAreaView, StatusBar, StyleSheet, Text, View } from 'react-native';
import NurseDashboard from './src/NurseDashboard';
import NurseSignInPreview from './src/NurseSignInPreview';
import { demoCareRequest } from './src/demoCareStore';
import { theme } from './src/theme';

export default function App() {
  const [dashboard, setDashboard] = useState(false);
  return <SafeAreaView style={styles.screen}>
    <StatusBar barStyle="light-content" />
    {dashboard ? <>
      <View style={styles.banner}>
        <Text style={styles.bannerText}>Dashboard preview · Fictional data</Text>
        <Pressable accessibilityRole="button" onPress={() => setDashboard(false)}>
          <Text style={styles.back}>Back to sign in</Text>
        </Pressable>
      </View>
      <NurseDashboard request={demoCareRequest} />
    </> : <NurseSignInPreview onContinue={() => setDashboard(true)} />}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.deep },
  banner: { backgroundColor: theme.pale, padding: 7, alignItems: 'center', gap: 3 },
  bannerText: { color: theme.ink, fontSize: 12, fontWeight: '600' },
  back: { color: theme.green, fontSize: 13, fontWeight: '700' },
});
