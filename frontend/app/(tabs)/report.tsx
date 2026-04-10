import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Platform, TouchableOpacity,
  TextInput, ScrollView, Alert, ActivityIndicator,
  KeyboardAvoidingView, Keyboard
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const mono = Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' });
const monoBold = Platform.select({ ios: 'Courier-Bold', android: 'monospace', default: 'monospace' });

interface Complaint {
  id: string;
  authority_email: string;
  decibel_level: number;
  latitude: number;
  longitude: number;
  location_name: string;
  status: string;
  sent_at: string;
}

export default function ReportScreen() {
  const params = useLocalSearchParams<{ db?: string; lat?: string; lng?: string; time?: string }>();

  const [authorityEmail, setAuthorityEmail] = useState('');
  const [decibelLevel, setDecibelLevel] = useState(params.db || '');
  const [latitude, setLatitude] = useState(params.lat || '');
  const [longitude, setLongitude] = useState(params.lng || '');
  const [timestamp, setTimestamp] = useState(
    params.time || new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'medium' }) + ' IST'
  );
  const [locationName, setLocationName] = useState('');
  const [sending, setSending] = useState(false);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loadingComplaints, setLoadingComplaints] = useState(true);

  useEffect(() => {
    if (params.db) setDecibelLevel(params.db);
    if (params.lat) setLatitude(params.lat);
    if (params.lng) setLongitude(params.lng);
    if (params.time) setTimestamp(params.time);
  }, [params.db, params.lat, params.lng, params.time]);

  useEffect(() => {
    fetchComplaints();
  }, []);

  const fetchComplaints = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/complaints`);
      const data = await res.json();
      setComplaints(data);
    } catch (_e) {} finally {
      setLoadingComplaints(false);
    }
  };

  const sendComplaint = async () => {
    Keyboard.dismiss();
    if (!authorityEmail.trim()) {
      Alert.alert('Required', 'Please enter the authority email address.');
      return;
    }
    if (!decibelLevel) {
      Alert.alert('Required', 'Decibel level is required. Go to Meter tab to measure.');
      return;
    }

    setSending(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/send-complaint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authority_email: authorityEmail.trim(),
          latitude: parseFloat(latitude) || 0,
          longitude: parseFloat(longitude) || 0,
          decibel_level: parseFloat(decibelLevel) || 0,
          timestamp: timestamp,
          location_name: locationName
        })
      });

      const data = await res.json();
      if (res.ok) {
        Alert.alert('Sent', 'Complaint email sent to the authority successfully.');
        fetchComplaints();
      } else {
        Alert.alert('Error', data.detail || 'Failed to send complaint');
      }
    } catch (_e) {
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const dbLevel = parseFloat(decibelLevel) || 0;
  const severityColor = dbLevel >= 85 ? '#FF3B30' : dbLevel >= 70 ? '#FFCC00' : '#0A0A0A';

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView style={styles.scrollView} keyboardShouldPersistTaps="handled">
        {/* Level Display */}
        {decibelLevel ? (
          <View style={[styles.levelDisplay, { borderLeftColor: severityColor, borderLeftWidth: 4 }]}>
            <View style={styles.levelRow}>
              <Text testID="complaint-db-display" style={[styles.levelValue, { color: severityColor }]}>
                {parseFloat(decibelLevel).toFixed(1)}
              </Text>
              <Text style={[styles.levelUnit, { color: severityColor }]}>dB</Text>
            </View>
            <Text style={styles.levelLabel}>
              {dbLevel >= 85 ? 'EXTREME DANGER' : dbLevel >= 70 ? 'WARNING' : 'MODERATE'}
            </Text>
          </View>
        ) : null}

        {/* Form */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>COMPLAINT DETAILS</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>AUTHORITY EMAIL *</Text>
            <TextInput
              testID="authority-email-input"
              style={styles.input}
              value={authorityEmail}
              onChangeText={setAuthorityEmail}
              placeholder="authority@example.com"
              placeholderTextColor="#9CA3AF"
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>LOCATION NAME</Text>
            <TextInput
              testID="location-name-input"
              style={styles.input}
              value={locationName}
              onChangeText={setLocationName}
              placeholder="e.g., Park Street, Kolkata"
              placeholderTextColor="#9CA3AF"
            />
          </View>

          <View style={styles.row}>
            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.inputLabel}>LATITUDE</Text>
              <TextInput
                testID="latitude-input"
                style={styles.input}
                value={latitude}
                onChangeText={setLatitude}
                keyboardType="numeric"
                placeholder="0.0000"
                placeholderTextColor="#9CA3AF"
              />
            </View>
            <View style={{ width: 12 }} />
            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.inputLabel}>LONGITUDE</Text>
              <TextInput
                testID="longitude-input"
                style={styles.input}
                value={longitude}
                onChangeText={setLongitude}
                keyboardType="numeric"
                placeholder="0.0000"
                placeholderTextColor="#9CA3AF"
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>DECIBEL LEVEL</Text>
            <TextInput
              testID="decibel-input"
              style={styles.input}
              value={decibelLevel}
              onChangeText={setDecibelLevel}
              keyboardType="numeric"
              placeholder="0.0"
              placeholderTextColor="#9CA3AF"
            />
          </View>

          <TouchableOpacity
            testID="send-complaint-btn"
            style={[styles.sendButton, sending && styles.sendButtonDisabled]}
            onPress={sendComplaint}
            disabled={sending}
            activeOpacity={0.8}
          >
            {sending ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="send" size={18} color="#FFFFFF" />
                <Text style={styles.sendButtonText}>SEND COMPLAINT</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* History */}
        <View style={styles.historySection}>
          <Text style={styles.sectionTitle}>COMPLAINT HISTORY</Text>
          {loadingComplaints ? (
            <ActivityIndicator size="small" color="#0A0A0A" />
          ) : complaints.length === 0 ? (
            <View style={styles.emptyHistory}>
              <Ionicons name="document-text-outline" size={32} color="#D1D5DB" />
              <Text style={styles.emptyText}>No complaints sent yet</Text>
            </View>
          ) : (
            complaints.slice(0, 10).map((c, i) => {
              const cColor = (c.decibel_level || 0) >= 85 ? '#FF3B30' : '#FFCC00';
              return (
                <View key={i} style={styles.complaintItem} testID={`complaint-${i}`}>
                  <View style={styles.complaintHeader}>
                    <Text style={[styles.complaintDb, { color: cColor }]}>
                      {c.decibel_level?.toFixed(1)} dB
                    </Text>
                    <View style={styles.sentBadge}>
                      <Text style={styles.sentBadgeText}>SENT</Text>
                    </View>
                  </View>
                  <Text style={styles.complaintEmail}>
                    <Ionicons name="mail-outline" size={12} color="#52525B" /> {c.authority_email}
                  </Text>
                  {c.location_name ? (
                    <Text style={styles.complaintLocation}>
                      <Ionicons name="location-outline" size={12} color="#52525B" /> {c.location_name}
                    </Text>
                  ) : null}
                  <Text style={styles.complaintTime}>
                    {(c as any).sent_at_ist || (c.sent_at ? new Date(c.sent_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : '\u2014')}
                  </Text>
                </View>
              );
            })
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  scrollView: { flex: 1 },
  levelDisplay: {
    padding: 16, margin: 16, marginBottom: 0,
    borderWidth: 2, borderColor: '#0A0A0A', backgroundColor: '#F9FAFB',
  },
  levelRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  levelValue: { fontSize: 40, fontWeight: '900', fontFamily: monoBold },
  levelUnit: { fontSize: 18, fontWeight: '700', fontFamily: mono },
  levelLabel: {
    fontSize: 10, fontWeight: '700', color: '#52525B',
    letterSpacing: 2, fontFamily: mono, marginTop: 4,
  },
  formSection: { padding: 16 },
  sectionTitle: {
    fontSize: 10, fontWeight: '900', color: '#52525B',
    letterSpacing: 3, fontFamily: monoBold, marginBottom: 16,
  },
  inputGroup: { marginBottom: 14 },
  inputLabel: {
    fontSize: 10, fontWeight: '700', color: '#52525B',
    letterSpacing: 1.5, fontFamily: mono, marginBottom: 6,
  },
  input: {
    borderWidth: 2, borderColor: '#0A0A0A', paddingHorizontal: 12, paddingVertical: 12,
    fontSize: 14, color: '#0A0A0A', fontFamily: mono,
  },
  row: { flexDirection: 'row' },
  sendButton: {
    backgroundColor: '#0A0A0A', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', paddingVertical: 16, gap: 10, marginTop: 4,
  },
  sendButtonDisabled: { backgroundColor: '#52525B' },
  sendButtonText: {
    color: '#FFFFFF', fontSize: 13, fontWeight: '900',
    letterSpacing: 2, fontFamily: monoBold,
  },
  historySection: { padding: 16, borderTopWidth: 2, borderColor: '#0A0A0A' },
  emptyHistory: { alignItems: 'center', padding: 24, gap: 8 },
  emptyText: { fontSize: 13, color: '#52525B' },
  complaintItem: {
    padding: 12, borderWidth: 1, borderColor: '#0A0A0A', marginBottom: 8,
  },
  complaintHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6,
  },
  complaintDb: { fontSize: 20, fontWeight: '900', fontFamily: monoBold },
  sentBadge: {
    backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 2,
    borderWidth: 1, borderColor: '#22C55E',
  },
  sentBadgeText: { fontSize: 9, fontWeight: '900', color: '#22C55E', letterSpacing: 1, fontFamily: mono },
  complaintEmail: { fontSize: 12, color: '#0A0A0A', marginBottom: 2 },
  complaintLocation: { fontSize: 11, color: '#52525B', marginBottom: 2 },
  complaintTime: { fontSize: 10, color: '#52525B', fontFamily: mono, marginTop: 4 },
});
