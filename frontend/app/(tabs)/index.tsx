import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Platform, Animated
} from 'react-native';
import {
  useAudioRecorder, useAudioRecorderState,
  RecordingPresets, AudioModule, setAudioModeAsync
} from 'expo-audio';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const mono = Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' });
const monoBold = Platform.select({ ios: 'Courier-Bold', android: 'monospace', default: 'monospace' });

const METERING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

// Calibration: dBFS → approximate SPL
// Smartphone mics typically need +90 offset (not +130)
// dBFS -50 (quiet) → 40 dB, dBFS -20 (talking) → 70 dB, dBFS 0 (very loud) → 90 dB
const DBFS_OFFSET = 90;
const DB_MIN = 20;
const DB_MAX = 110; // Smartphones can't reliably measure above ~110 dB
const toSPL = (dBFS: number) => Math.max(DB_MIN, Math.min(DB_MAX, dBFS + DBFS_OFFSET));

export default function MeterScreen() {
  const insets = useSafeAreaInsets();

  const [isMonitoring, setIsMonitoring] = useState(false);
  const [isSimulation, setIsSimulation] = useState(false);
  const [currentDb, setCurrentDb] = useState(0);
  const [minDb, setMinDb] = useState(999);
  const [maxDb, setMaxDb] = useState(0);
  const [avgDb, setAvgDb] = useState(0);
  const [location, setLocation] = useState<any>(null);
  const [readingCount, setReadingCount] = useState(0);
  const readingsRef = useRef<number[]>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const router = useRouter();

  // Refs for callback closure
  const monitorStateRef = useRef({ isMonitoring: false, isSimulation: false });
  useEffect(() => {
    monitorStateRef.current = { isMonitoring, isSimulation };
  }, [isMonitoring, isSimulation]);

  const processReading = useCallback((spl: number) => {
    const rounded = Math.round(spl * 10) / 10;
    setCurrentDb(rounded);
    readingsRef.current.push(rounded);
    const r = readingsRef.current;
    setReadingCount(r.length);
    setMinDb(Math.round(Math.min(...r) * 10) / 10);
    setMaxDb(Math.round(Math.max(...r) * 10) / 10);
    setAvgDb(Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 10) / 10);
  }, []);
  const processReadingRef = useRef(processReading);
  processReadingRef.current = processReading;

  // Primary metering via statusListener callback (works best on Expo Go)
  const recorder = useAudioRecorder(METERING_OPTIONS, (status: any) => {
    const { isMonitoring: monitoring, isSimulation: sim } = monitorStateRef.current;
    if (monitoring && !sim && status.isRecording) {
      const metering = status.metering;
      if (metering != null && typeof metering === 'number') {
        processReadingRef.current(toSPL(metering));
      }
    }
  });
  const recorderState = useAudioRecorderState(recorder, 250);

  // Fallback: process metering from hook state (if callback doesn't fire)
  useEffect(() => {
    if (isMonitoring && !isSimulation && recorderState.isRecording) {
      const metering = (recorderState as any).metering;
      if (metering != null && typeof metering === 'number') {
        // Only use this if no readings came from callback recently
        if (readingsRef.current.length === 0 ||
            Date.now() - (lastCallbackRef.current || 0) > 500) {
          processReading(toSPL(metering));
        }
      }
    }
  }, [recorderState]);

  const lastCallbackRef = useRef<number>(0);
  // Update lastCallback time from the statusListener
  const origProcessReading = processReading;
  processReadingRef.current = (spl: number) => {
    lastCallbackRef.current = Date.now();
    origProcessReading(spl);
  };

  const getStatusColor = useCallback(() => {
    if (!isMonitoring) return '#0A0A0A';
    if (currentDb >= 85) return '#FF3B30';
    if (currentDb >= 70) return '#FFCC00';
    return '#0A0A0A';
  }, [isMonitoring, currentDb]);

  const getStatusLabel = useCallback(() => {
    if (!isMonitoring) return 'READY';
    if (currentDb >= 85) return 'DANGER';
    if (currentDb >= 70) return 'WARNING';
    return 'SAFE';
  }, [isMonitoring, currentDb]);

  // Pulse animation for danger
  useEffect(() => {
    if (isMonitoring && currentDb >= 85) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.08, duration: 200, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(1);
    }
  }, [isMonitoring, currentDb >= 85]);

  const getLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setLocation(loc.coords);
      }
    } catch (_e) {}
  };

  const startMonitoring = async () => {
    getLocation().catch(() => {});

    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        startSimulation();
        return;
      }

      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });

      readingsRef.current = [];
      setMinDb(999); setMaxDb(0); setAvgDb(0); setReadingCount(0);
      lastCallbackRef.current = 0;

      await recorder.prepareToRecordAsync();
      recorder.record();

      setIsSimulation(false);
      setIsMonitoring(true);
    } catch (_error) {
      startSimulation();
    }
  };

  const startSimulation = () => {
    readingsRef.current = [];
    setMinDb(999); setMaxDb(0); setAvgDb(0); setReadingCount(0);
    setIsSimulation(true);
    setIsMonitoring(true);

    let phase = 0;
    intervalRef.current = setInterval(() => {
      phase += 0.08;
      const base = 35 + Math.sin(phase) * 12 + Math.random() * 15;
      processReading(Math.max(DB_MIN, Math.min(DB_MAX, base)));
    }, 300);
  };

  const stopMonitoring = async () => {
    if (isSimulation) {
      if (intervalRef.current) clearInterval(intervalRef.current);
    } else {
      try { await recorder.stop(); } catch (_e) {}
    }

    if (avgDb > 0) {
      try {
        await fetch(`${BACKEND_URL}/api/noise-readings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            latitude: location?.latitude || 0,
            longitude: location?.longitude || 0,
            decibel_level: avgDb,
            location_name: ''
          })
        });
      } catch (_e) {}
    }
    setIsMonitoring(false);
    setIsSimulation(false);
  };

  const handleReport = () => {
    router.push({
      pathname: '/report',
      params: {
        db: currentDb.toFixed(1),
        lat: (location?.latitude || 0).toString(),
        lng: (location?.longitude || 0).toString(),
        time: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'medium' }) + ' IST'
      }
    });
  };

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      try { recorder.stop(); } catch (_e) {}
    };
  }, []);

  const statusColor = getStatusColor();
  const statusLabel = getStatusLabel();
  const isWarning = statusColor === '#FFCC00';

  return (
    <View style={styles.container}>
      {/* Status Banner */}
      <View style={[styles.statusBanner, { backgroundColor: statusColor }]}>
        <Text style={[styles.statusText, { color: isWarning ? '#0A0A0A' : '#FFFFFF' }]}>
          {statusLabel}
        </Text>
      </View>

      {/* Main dB Display */}
      <Animated.View style={[styles.meterContainer, { transform: [{ scale: pulseAnim }] }]}>
        <Text testID="db-value" style={[styles.dbValue, { color: statusColor }]}>
          {isMonitoring ? Math.round(currentDb) : '\u2014'}
        </Text>
        <Text style={[styles.dbUnit, { color: statusColor }]}>dB SPL</Text>
        {isMonitoring && (
          <View style={styles.modeRow}>
            <View style={[styles.modeBadge, isSimulation ? styles.simBadge : styles.micBadge]}>
              <Ionicons
                name={isSimulation ? 'pulse' : 'mic'}
                size={10}
                color={isSimulation ? '#52525B' : '#22C55E'}
              />
              <Text style={[styles.modeText, !isSimulation && { color: '#22C55E' }]}>
                {isSimulation ? 'SIMULATED' : 'LIVE MIC'}
              </Text>
            </View>
            <Text style={styles.sampleCount}>{readingCount} SAMPLES</Text>
          </View>
        )}
      </Animated.View>

      {/* Stats */}
      {isMonitoring && readingCount > 0 && (
        <View style={styles.statsContainer}>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>MIN</Text>
            <Text style={styles.statValue}>{minDb.toFixed(0)}</Text>
          </View>
          <View style={[styles.statItem, styles.statBorder]}>
            <Text style={styles.statLabel}>AVG</Text>
            <Text style={styles.statValue}>{avgDb.toFixed(0)}</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>MAX</Text>
            <Text style={styles.statValue}>{maxDb.toFixed(0)}</Text>
          </View>
        </View>
      )}

      {/* Thresholds */}
      <View style={styles.thresholds}>
        <View style={styles.thresholdItem}>
          <View style={[styles.thresholdDot, { backgroundColor: '#0A0A0A' }]} />
          <Text style={styles.thresholdText}>{'<'}70 SAFE</Text>
        </View>
        <View style={styles.thresholdItem}>
          <View style={[styles.thresholdDot, { backgroundColor: '#FFCC00' }]} />
          <Text style={styles.thresholdText}>70-85 WARN</Text>
        </View>
        <View style={styles.thresholdItem}>
          <View style={[styles.thresholdDot, { backgroundColor: '#FF3B30' }]} />
          <Text style={styles.thresholdText}>{'>'}85 DANGER</Text>
        </View>
      </View>

      {/* Controls */}
      <View style={styles.controlsContainer}>
        {isMonitoring && currentDb >= 70 && (
          <TouchableOpacity
            testID="report-btn"
            style={[styles.reportButton, {
              backgroundColor: currentDb >= 85 ? '#FF3B30' : '#FFCC00'
            }]}
            onPress={handleReport}
            activeOpacity={0.8}
          >
            <Ionicons name="warning" size={20} color={currentDb >= 85 ? '#FFF' : '#0A0A0A'} />
            <Text style={[styles.reportText, {
              color: currentDb >= 85 ? '#FFF' : '#0A0A0A'
            }]}>REPORT TO AUTHORITY</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          testID={isMonitoring ? "stop-monitoring-btn" : "start-monitoring-btn"}
          style={[styles.mainButton, isMonitoring ? styles.stopBtn : styles.startBtn]}
          onPress={isMonitoring ? stopMonitoring : startMonitoring}
          activeOpacity={0.8}
        >
          <Ionicons name={isMonitoring ? "stop" : "mic"} size={28} color="#FFFFFF" />
          <Text style={styles.mainButtonText}>
            {isMonitoring ? 'STOP' : 'START MONITORING'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Location */}
      {location && (
        <View style={[styles.locationBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          <Ionicons name="location-sharp" size={14} color="#52525B" />
          <Text style={styles.locationText}>
            {location.latitude.toFixed(4)}°N, {location.longitude.toFixed(4)}°E
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  statusBanner: { paddingVertical: 10, alignItems: 'center' },
  statusText: {
    fontFamily: monoBold, fontSize: 13, fontWeight: '900', letterSpacing: 4,
  },
  meterContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  dbValue: {
    fontSize: 120, fontWeight: '900', fontFamily: monoBold,
    letterSpacing: -6, lineHeight: 130,
  },
  dbUnit: {
    fontSize: 18, fontWeight: '700', fontFamily: mono, letterSpacing: 6, marginTop: -8,
  },
  modeRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14,
  },
  modeBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1,
  },
  simBadge: { borderColor: '#D1D5DB', backgroundColor: '#F9FAFB' },
  micBadge: { borderColor: '#22C55E', backgroundColor: '#F0FDF4' },
  modeText: {
    fontSize: 9, fontWeight: '700', color: '#52525B',
    fontFamily: mono, letterSpacing: 1,
  },
  sampleCount: {
    fontSize: 10, color: '#52525B', fontFamily: mono, letterSpacing: 1,
  },
  statsContainer: {
    flexDirection: 'row', borderTopWidth: 2, borderBottomWidth: 2, borderColor: '#0A0A0A',
  },
  statItem: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  statBorder: { borderLeftWidth: 2, borderRightWidth: 2, borderColor: '#0A0A0A' },
  statLabel: {
    fontSize: 10, fontWeight: '700', color: '#52525B', letterSpacing: 3, fontFamily: mono,
  },
  statValue: {
    fontSize: 28, fontWeight: '900', color: '#0A0A0A', fontFamily: monoBold, marginTop: 2,
  },
  thresholds: {
    flexDirection: 'row', justifyContent: 'center', paddingVertical: 12, gap: 16,
  },
  thresholdItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  thresholdDot: { width: 8, height: 8 },
  thresholdText: { fontSize: 9, color: '#52525B', fontFamily: mono, letterSpacing: 0.5 },
  controlsContainer: { paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
  mainButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 18, gap: 12,
  },
  startBtn: { backgroundColor: '#0A0A0A' },
  stopBtn: { backgroundColor: '#FF3B30' },
  mainButtonText: {
    color: '#FFFFFF', fontSize: 15, fontWeight: '900', letterSpacing: 2, fontFamily: monoBold,
  },
  reportButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 14, gap: 8, borderWidth: 2, borderColor: '#0A0A0A',
  },
  reportText: { fontSize: 12, fontWeight: '900', letterSpacing: 1.5, fontFamily: monoBold },
  locationBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 8, gap: 4, borderTopWidth: 1, borderColor: '#E5E7EB',
  },
  locationText: { fontSize: 11, color: '#52525B', fontFamily: mono, letterSpacing: 0.5 },
});
