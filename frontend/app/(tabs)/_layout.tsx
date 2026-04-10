import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform } from 'react-native';

const mono = Platform.select({ ios: 'Courier-Bold', android: 'monospace', default: 'monospace' });

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 2,
          borderTopColor: '#0A0A0A',
          height: Platform.OS === 'ios' ? 88 : 64,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
          paddingTop: 8,
          elevation: 0,
          shadowOpacity: 0,
        },
        tabBarActiveTintColor: '#FF3B30',
        tabBarInactiveTintColor: '#52525B',
        tabBarLabelStyle: {
          fontFamily: mono,
          fontSize: 9,
          fontWeight: '700',
          letterSpacing: 1.5,
        },
        headerStyle: {
          backgroundColor: '#0A0A0A',
          elevation: 0,
          shadowOpacity: 0,
        },
        headerTitleStyle: {
          fontWeight: '900',
          fontSize: 15,
          letterSpacing: 2,
          color: '#FFFFFF',
          fontFamily: mono,
        },
        headerTintColor: '#FFFFFF',
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'METER',
          headerTitle: 'DECIBEL WATCH',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="mic" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="heatmap"
        options={{
          title: 'MAP',
          headerTitle: 'NOISE MAP',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="map" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="predictions"
        options={{
          title: 'PREDICT',
          headerTitle: 'AI PREDICTIONS',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="analytics" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="report"
        options={{
          title: 'REPORT',
          headerTitle: 'SEND REPORT',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="mail" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
