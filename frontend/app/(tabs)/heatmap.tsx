import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Platform, ActivityIndicator,
  TouchableOpacity, ScrollView
} from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const mono = Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' });
const monoBold = Platform.select({ ios: 'Courier-Bold', android: 'monospace', default: 'monospace' });

interface NoiseReading {
  latitude: number;
  longitude: number;
  decibel_level: number;
  location_name: string;
  timestamp: string;
}

export default function HeatmapScreen() {
  const [readings, setReadings] = useState<NoiseReading[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchReadings();
  }, []);

  const fetchReadings = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${BACKEND_URL}/api/noise-readings`);
      const data = await res.json();
      setReadings(data);
    } catch (_e) {
      setError('Failed to load noise data');
    } finally {
      setLoading(false);
    }
  };

  const generateMapHtml = () => {
    const heatData = readings.map(r => [
      r.latitude,
      r.longitude,
      Math.min(1, Math.max(0.1, (r.decibel_level - 30) / 80))
    ]);

    return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://unpkg.com/leaflet.heat@0.2.0/dist/leaflet-heat.js"></script>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:monospace;background:#fff}
#map{height:100vh;width:100vw}
.leaflet-tile{filter:grayscale(100%) contrast(1.1)}
.info{position:fixed;top:10px;right:10px;z-index:1000;background:#fff;border:2px solid #0A0A0A;padding:12px;font-size:11px;letter-spacing:1px}
.info h3{margin:0 0 8px 0;font-size:11px;letter-spacing:2px;font-weight:900}
.legend{display:flex;align-items:center;gap:6px;margin:3px 0}
.dot{width:10px;height:10px;display:inline-block}
</style>
</head><body>
<div id="map"></div>
<div class="info">
<h3>NOISE LEVELS</h3>
<div class="legend"><span class="dot" style="background:#0A0A0A"></span><span>&lt;70 dB SAFE</span></div>
<div class="legend"><span class="dot" style="background:#FFCC00"></span><span>70-85 dB WARN</span></div>
<div class="legend"><span class="dot" style="background:#FF3B30"></span><span>&gt;85 dB DANGER</span></div>
<div style="margin-top:8px;color:#52525B;font-size:10px">${readings.length} READINGS</div>
</div>
<script>
var map=L.map('map',{zoomControl:false}).setView([22.5,80],5);
L.control.zoom({position:'bottomleft'}).addTo(map);
L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',{
attribution:'OSM CARTO',maxZoom:19}).addTo(map);
var heatData=${JSON.stringify(heatData)};
if(heatData.length>0){
L.heatLayer(heatData,{radius:25,blur:15,maxZoom:17,minOpacity:0.4,
gradient:{0.0:'#0A0A0A',0.3:'#52525B',0.5:'#FFCC00',0.7:'#FF8800',1.0:'#FF3B30'}}).addTo(map);
var lats=heatData.map(function(d){return d[0]});
var lngs=heatData.map(function(d){return d[1]});
map.fitBounds([[Math.min.apply(null,lats),Math.min.apply(null,lngs)],
[Math.max.apply(null,lats),Math.max.apply(null,lngs)]],{padding:[40,40]});
}
</script>
</body></html>`;
  };

  const getDbColor = (db: number) => {
    if (db >= 85) return '#FF3B30';
    if (db >= 70) return '#FFCC00';
    return '#0A0A0A';
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0A0A0A" />
        <Text style={styles.loadingText}>LOADING NOISE DATA...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Ionicons name="alert-circle" size={48} color="#FF3B30" />
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity testID="retry-btn" style={styles.retryBtn} onPress={fetchReadings}>
          <Text style={styles.retryText}>RETRY</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // For web platform, show a list view since WebView may not work well
  if (Platform.OS === 'web') {
    const locationMap = new Map<string, { readings: NoiseReading[]; totalDb: number }>();
    readings.forEach(r => {
      if (!r.location_name) return;
      const existing = locationMap.get(r.location_name);
      if (existing) {
        existing.readings.push(r);
        existing.totalDb += r.decibel_level;
      } else {
        locationMap.set(r.location_name, { readings: [r], totalDb: r.decibel_level });
      }
    });

    return (
      <ScrollView style={styles.container} testID="heatmap-web-fallback">
        <View style={styles.webHeader}>
          <Text style={styles.webTitle}>NOISE MAP</Text>
          <Text style={styles.webSubtitle}>{readings.length} readings from {locationMap.size} locations</Text>
        </View>
        {Array.from(locationMap.entries()).map(([name, data], i) => {
          const avgDb = data.totalDb / data.readings.length;
          const color = getDbColor(avgDb);
          const barWidth = Math.min(100, (avgDb / 110) * 100);
          return (
            <View key={i} style={styles.locRow}>
              <View style={styles.locInfo}>
                <View style={[styles.locDot, { backgroundColor: color }]} />
                <Text style={styles.locName}>{name}</Text>
              </View>
              <View style={styles.locBarTrack}>
                <View style={[styles.locBar, { width: `${barWidth}%`, backgroundColor: color }]} />
              </View>
              <Text style={[styles.locDb, { color }]}>{avgDb.toFixed(0)} dB</Text>
            </View>
          );
        })}
      </ScrollView>
    );
  }

  return (
    <View style={styles.container} testID="heatmap-container">
      <WebView
        source={{ html: generateMapHtml() }}
        style={styles.webview}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        startInLoadingState={true}
        renderLoading={() => (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color="#0A0A0A" />
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF', gap: 12 },
  loadingText: { fontSize: 11, color: '#52525B', letterSpacing: 2, fontFamily: mono, marginTop: 12 },
  errorText: { fontSize: 14, color: '#FF3B30', letterSpacing: 1, fontFamily: mono },
  retryBtn: { borderWidth: 2, borderColor: '#0A0A0A', paddingHorizontal: 24, paddingVertical: 12, marginTop: 8 },
  retryText: { fontSize: 12, fontWeight: '900', color: '#0A0A0A', letterSpacing: 2, fontFamily: monoBold },
  webview: { flex: 1 },
  loadingOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff',
  },
  // Web fallback styles
  webHeader: { padding: 20, borderBottomWidth: 2, borderColor: '#0A0A0A' },
  webTitle: { fontSize: 24, fontWeight: '900', color: '#0A0A0A', letterSpacing: -1 },
  webSubtitle: { fontSize: 11, color: '#52525B', letterSpacing: 1, fontFamily: mono, marginTop: 4 },
  locRow: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: '#E5E7EB' },
  locInfo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  locDot: { width: 10, height: 10 },
  locName: { fontSize: 13, fontWeight: '700', color: '#0A0A0A' },
  locBarTrack: { height: 8, backgroundColor: '#F3F4F6', marginBottom: 4 },
  locBar: { height: '100%' },
  locDb: { fontSize: 14, fontWeight: '900', fontFamily: monoBold },
});
