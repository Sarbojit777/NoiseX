import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Platform, TouchableOpacity,
  ScrollView, ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const mono = Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' });
const monoBold = Platform.select({ ios: 'Courier-Bold', android: 'monospace', default: 'monospace' });

interface LocationData {
  name: string;
  latitude: number;
  longitude: number;
  avg_db: number;
  readings_count: number;
}

interface Prediction {
  hour: number;
  label: string;
  predicted_db: number;
}

export default function PredictionsScreen() {
  const [locations, setLocations] = useState<LocationData[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<LocationData | null>(null);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [summary, setSummary] = useState('');
  const [riskLevel, setRiskLevel] = useState('');
  const [loading, setLoading] = useState(false);
  const [locationsLoading, setLocationsLoading] = useState(true);

  useEffect(() => {
    fetchLocations();
  }, []);

  const fetchLocations = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/locations`);
      const data = await res.json();
      setLocations(data);
    } catch (_e) {
      console.log('Failed to fetch locations');
    } finally {
      setLocationsLoading(false);
    }
  };

  const getPrediction = async (loc: LocationData) => {
    setSelectedLocation(loc);
    setLoading(true);
    setPredictions([]);
    setSummary('');
    setRiskLevel('');

    try {
      const res = await fetch(`${BACKEND_URL}/api/predict-noise`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: loc.latitude, longitude: loc.longitude })
      });
      const data = await res.json();
      setPredictions(data.predictions || []);
      setSummary(data.summary || '');
      setRiskLevel(data.risk_level || 'unknown');
    } catch (_e) {
      setSummary('Failed to get prediction. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const getDbColor = (db: number) => {
    if (db >= 85) return '#FF3B30';
    if (db >= 70) return '#FFCC00';
    return '#0A0A0A';
  };

  const getRiskColor = (risk: string) => {
    if (risk === 'extreme' || risk === 'high') return '#FF3B30';
    if (risk === 'moderate') return '#FFCC00';
    return '#0A0A0A';
  };

  const maxDb = predictions.length > 0 ? Math.max(...predictions.map(p => p.predicted_db), 100) : 100;

  return (
    <ScrollView style={styles.container} testID="predictions-screen">
      {/* Location Picker */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>SELECT LOCATION</Text>
        {locationsLoading ? (
          <ActivityIndicator size="small" color="#0A0A0A" />
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {locations.map((loc, i) => {
              const isSelected = selectedLocation?.name === loc.name;
              return (
                <TouchableOpacity
                  key={i}
                  testID={`location-${i}`}
                  style={[styles.locationChip, isSelected && styles.locationChipActive]}
                  onPress={() => getPrediction(loc)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.chipName, isSelected && styles.chipNameActive]}>
                    {loc.name}
                  </Text>
                  <Text style={[styles.chipDb, { color: isSelected ? '#FFF' : getDbColor(loc.avg_db) }]}>
                    {loc.avg_db.toFixed(0)} dB avg
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Loading */}
      {loading && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#0A0A0A" />
          <Text style={styles.loadingText}>ANALYZING PATTERNS...</Text>
          <Text style={styles.loadingSubtext}>AI is processing historical data</Text>
        </View>
      )}

      {/* Results */}
      {!loading && predictions.length > 0 && (
        <>
          {/* Risk Banner */}
          <View style={[styles.riskBanner, { backgroundColor: getRiskColor(riskLevel) }]}>
            <Ionicons
              name={riskLevel === 'extreme' || riskLevel === 'high' ? 'warning' : 'shield-checkmark'}
              size={18}
              color={riskLevel === 'moderate' ? '#0A0A0A' : '#FFF'}
            />
            <Text style={[styles.riskText, {
              color: riskLevel === 'moderate' ? '#0A0A0A' : '#FFF'
            }]}>
              RISK LEVEL: {riskLevel.toUpperCase()}
            </Text>
          </View>

          {/* Summary */}
          <View style={styles.summarySection}>
            <Ionicons name="bulb" size={16} color="#0A0A0A" />
            <Text style={styles.summaryText}>{summary}</Text>
          </View>

          {/* Stats */}
          <View style={styles.quickStats}>
            <View style={styles.qStatItem}>
              <Text style={styles.qStatLabel}>PEAK</Text>
              <Text style={[styles.qStatValue, {
                color: getDbColor(Math.max(...predictions.map(p => p.predicted_db)))
              }]}>
                {Math.max(...predictions.map(p => p.predicted_db)).toFixed(0)} dB
              </Text>
            </View>
            <View style={[styles.qStatItem, styles.qStatBorder]}>
              <Text style={styles.qStatLabel}>AVG</Text>
              <Text style={styles.qStatValue}>
                {(predictions.reduce((a, b) => a + b.predicted_db, 0) / predictions.length).toFixed(0)} dB
              </Text>
            </View>
            <View style={styles.qStatItem}>
              <Text style={styles.qStatLabel}>LOW</Text>
              <Text style={styles.qStatValue}>
                {Math.min(...predictions.map(p => p.predicted_db)).toFixed(0)} dB
              </Text>
            </View>
          </View>

          {/* Chart */}
          <View style={styles.chartSection}>
            <Text style={styles.sectionTitle}>24-HOUR FORECAST</Text>
            {predictions.map((p, i) => {
              const barWidth = Math.max(5, (p.predicted_db / maxDb) * 100);
              const color = getDbColor(p.predicted_db);
              return (
                <View key={i} style={styles.barRow} testID={`prediction-bar-${i}`}>
                  <Text style={styles.barLabel}>{p.label}</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.bar, { width: `${barWidth}%`, backgroundColor: color }]} />
                  </View>
                  <Text style={[styles.barValue, { color }]}>{p.predicted_db.toFixed(0)}</Text>
                </View>
              );
            })}
          </View>
        </>
      )}

      {/* Empty State */}
      {!loading && predictions.length === 0 && !selectedLocation && (
        <View style={styles.emptyState}>
          <Ionicons name="analytics-outline" size={56} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>AI NOISE PREDICTION</Text>
          <Text style={styles.emptyText}>
            Select a location above to get AI-powered noise level predictions based on historical data
          </Text>
        </View>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  section: { padding: 16, borderBottomWidth: 2, borderColor: '#0A0A0A' },
  sectionTitle: {
    fontSize: 10, fontWeight: '900', color: '#52525B', letterSpacing: 3,
    fontFamily: monoBold, marginBottom: 12,
  },
  locationChip: {
    paddingHorizontal: 14, paddingVertical: 10, borderWidth: 2,
    borderColor: '#0A0A0A', marginRight: 8, minWidth: 110,
  },
  locationChipActive: { backgroundColor: '#0A0A0A' },
  chipName: { fontSize: 11, fontWeight: '900', color: '#0A0A0A', letterSpacing: 0.5 },
  chipNameActive: { color: '#FFFFFF' },
  chipDb: { fontSize: 10, fontWeight: '700', marginTop: 2, fontFamily: mono },
  loadingContainer: { padding: 48, alignItems: 'center', gap: 8 },
  loadingText: { fontSize: 12, color: '#0A0A0A', letterSpacing: 2, fontFamily: monoBold },
  loadingSubtext: { fontSize: 11, color: '#52525B' },
  riskBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    padding: 12, gap: 8,
  },
  riskText: { fontSize: 12, fontWeight: '900', letterSpacing: 3, fontFamily: monoBold },
  summarySection: {
    flexDirection: 'row', padding: 16, gap: 10,
    borderBottomWidth: 1, borderColor: '#E5E7EB',
  },
  summaryText: { flex: 1, fontSize: 13, color: '#0A0A0A', lineHeight: 20 },
  quickStats: {
    flexDirection: 'row', borderBottomWidth: 2, borderColor: '#0A0A0A',
  },
  qStatItem: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  qStatBorder: { borderLeftWidth: 2, borderRightWidth: 2, borderColor: '#0A0A0A' },
  qStatLabel: { fontSize: 9, fontWeight: '700', color: '#52525B', letterSpacing: 2, fontFamily: mono },
  qStatValue: { fontSize: 20, fontWeight: '900', color: '#0A0A0A', fontFamily: monoBold, marginTop: 2 },
  chartSection: { padding: 16 },
  barRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 3, height: 18 },
  barLabel: { width: 48, fontSize: 9, color: '#52525B', fontFamily: mono },
  barTrack: { flex: 1, height: 12, backgroundColor: '#F3F4F6', marginHorizontal: 6 },
  bar: { height: '100%' },
  barValue: { width: 28, fontSize: 10, fontWeight: '900', textAlign: 'right', fontFamily: monoBold },
  emptyState: { padding: 48, alignItems: 'center', gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: '#0A0A0A', letterSpacing: 1, fontFamily: monoBold },
  emptyText: { fontSize: 13, color: '#52525B', textAlign: 'center', lineHeight: 20 },
});
