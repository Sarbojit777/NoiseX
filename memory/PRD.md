# Decibel Watch - Noise Pollution Monitor

## Overview
A mobile app that measures surrounding noise pollution levels in dB, allows users to send complaint emails to authorities, shows a crowd-sourced noise heatmap, and provides AI-powered noise predictions.

## Features

### 1. Noise Meter (Main Screen)
- Real-time dB measurement using device microphone
- Color-coded thresholds: <70 dB (SAFE/black), 70-85 dB (WARNING/yellow), >85 dB (DANGER/red)
- MIN/AVG/MAX statistics during recording session
- Location tagging via GPS
- Simulation mode for web preview

### 2. Noise Heatmap (MAP Tab)
- Crowd-sourced noise data visualization
- Leaflet heatmap with monochrome map (CartoDB Positron tiles)
- Color gradient: black → yellow → red based on dB levels
- Web fallback: list view with location bars

### 3. AI Predictions (PREDICT Tab)
- Location selector with 12 Indian city areas
- GPT-4.1-mini powered noise level predictions
- 24-hour forecast bar chart
- Risk level assessment (low/moderate/high/extreme)
- Fallback to statistical predictions if AI fails

### 4. Complaint Reports (REPORT Tab)
- User-configurable authority email
- Auto-populated from meter readings
- SendGrid email integration with formatted HTML
- Complaint history tracking

## Tech Stack
- **Frontend**: Expo (SDK 54) + React Native + TypeScript
- **Backend**: FastAPI + Python
- **Database**: MongoDB
- **Email**: SendGrid
- **AI**: OpenAI GPT-4.1-mini via Emergent Integrations
- **Maps**: Leaflet + leaflet-heat (via WebView)

## API Endpoints
- `GET /api/health` - Health check
- `GET /api/noise-readings` - Get all noise readings
- `POST /api/noise-readings` - Submit new reading
- `GET /api/locations` - Aggregated location data
- `POST /api/predict-noise` - AI noise predictions
- `POST /api/send-complaint` - Send complaint email
- `GET /api/complaints` - Complaint history

## Demo Data
1008 noise readings seeded from 12 Indian city locations across 7 days with realistic urban noise patterns.

## Design
Swiss/Brutalist aesthetic: monochrome base, sharp borders, no rounded corners, monospace typography, color used strictly for data state (safe/warning/danger).
