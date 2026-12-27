import { SafeAreaView, StatusBar, StyleSheet, Text, View } from 'react-native';
import NurseDashboard from './src/NurseDashboard';
import { demoCareRequest } from './src/demoCareStore';
import { theme } from './src/theme';

export default function App() {
  return <SafeAreaView style={styles.screen}>
    <StatusBar barStyle="light-content" />
    <View style={styles.banner}><Text style={styles.bannerText}>Dashboard preview · Fictional data</Text></View>
    <NurseDashboard request={demoCareRequest} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.deep },
  banner: { backgroundColor: theme.pale, paddingVertical: 5, alignItems: 'center' },
  bannerText: { color: theme.ink, fontSize: 12, fontWeight: '600' },
});
