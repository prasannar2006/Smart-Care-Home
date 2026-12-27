import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';
import { demoShifts, type DemoShift } from './demoShifts';
import { useState } from 'react';

export default function NurseSignInPreview({ onContinue }: { onContinue: (shift: DemoShift) => void }) {
  const [selected, setSelected] = useState<DemoShift>(demoShifts[0]);
  return <ScrollView contentContainerStyle={styles.page}>
    <View style={styles.hero}>
      <Text style={styles.brand}>♥  SMART CARE HOME</Text>
      <Text style={styles.kicker}>NURSING WORKSPACE</Text>
      <Text style={styles.title}>Welcome back.</Text>
      <Text style={styles.description}>Your care team workspace for daily tasks and resident observations.</Text>
    </View>
    <View style={styles.form}>
      <Text style={styles.heading}>Nurse sign in</Text>
      <Text style={styles.copy}>Choose a fictional nurse to demonstrate their assigned shift.</Text>
      <Text style={styles.label}>Example email</Text>
      <View style={styles.field}><Text style={styles.placeholder}>{selected.id}.nurse@example.com</Text></View>
      <Text style={styles.label}>Example password</Text>
      <View style={styles.field}><Text style={styles.placeholder}>••••••••</Text></View>
      <Text style={styles.label}>Demo nurse and shift</Text>
      {demoShifts.map(shift => <Pressable key={shift.id} accessibilityRole="button"
        accessibilityState={{ selected: selected.id === shift.id }}
        onPress={() => setSelected(shift)}
        style={[styles.field, selected.id === shift.id && styles.selected]}>
        <Text style={styles.label}>{shift.name}</Text>
        <Text style={styles.placeholder}>{shift.label} · {shift.hours}</Text>
      </Pressable>)}
      <Pressable accessibilityRole="button" onPress={() => onContinue(selected)} style={styles.button}>
        <Text style={styles.buttonText}>Enter demo workspace  →</Text>
      </Pressable>
      <Text style={styles.note}>Presentation mode uses fictional data. No credentials are collected.</Text>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, backgroundColor: theme.paper },
  hero: { backgroundColor: theme.deep, padding: 24, gap: 9 },
  brand: { color: theme.pale, fontSize: 13, fontWeight: '700', marginBottom: 20 },
  kicker: { color: theme.pale, fontSize: 11, fontWeight: '700' },
  title: { color: theme.white, fontFamily: theme.headingFont, fontSize: 36 },
  description: { color: '#d9e8df', fontSize: 16, lineHeight: 23 },
  form: { padding: 24, gap: 12 },
  heading: { color: theme.ink, fontFamily: theme.headingFont, fontSize: 28 },
  copy: { color: theme.copy, fontSize: 15 },
  label: { color: theme.ink, fontWeight: '600', fontSize: 14 },
  field: { backgroundColor: theme.white, borderColor: theme.line, borderWidth: 1, borderRadius: 8, padding: 14 },
  selected: { backgroundColor: theme.soft, borderColor: theme.green },
  placeholder: { color: theme.muted, fontSize: 15 },
  button: { backgroundColor: theme.green, borderRadius: 8, padding: 15, alignItems: 'center', marginTop: 6 },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
  note: { color: theme.muted, fontSize: 13, lineHeight: 19 },
});
