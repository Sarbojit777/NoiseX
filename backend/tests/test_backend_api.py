"""
Backend API Tests for Decibel Watch
Tests: health, noise-readings CRUD, locations aggregation, AI predictions, complaint sending
"""
import pytest
import requests
import os
import time
from dotenv import load_dotenv
from pathlib import Path

# Load frontend .env to get EXPO_PUBLIC_BACKEND_URL
frontend_env = Path(__file__).parent.parent.parent / 'frontend' / '.env'
load_dotenv(frontend_env)

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL')
if not BASE_URL:
    raise ValueError("EXPO_PUBLIC_BACKEND_URL not found in environment")
BASE_URL = BASE_URL.rstrip('/')


class TestHealthEndpoint:
    """Health check endpoint"""
    
    def test_health_check(self):
        response = requests.get(f"{BASE_URL}/api/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        assert "service" in data
        print(f"✓ Health check passed: {data}")


class TestNoiseReadings:
    """Noise readings CRUD operations"""
    
    def test_get_noise_readings_returns_seeded_data(self):
        """Verify seeded demo data (1008 readings from 12 cities)"""
        response = requests.get(f"{BASE_URL}/api/noise-readings")
        assert response.status_code == 200
        
        data = response.json()
        assert isinstance(data, list)
        assert len(data) >= 1008, f"Expected at least 1008 readings, got {len(data)}"
        
        # Verify data structure
        sample = data[0]
        assert "id" in sample
        assert "latitude" in sample
        assert "longitude" in sample
        assert "decibel_level" in sample
        assert "timestamp" in sample
        assert "location_name" in sample
        
        # Verify no MongoDB _id
        assert "_id" not in sample
        
        print(f"✓ GET /api/noise-readings returned {len(data)} readings")
    
    def test_create_noise_reading_and_verify_persistence(self):
        """Create new reading and verify it persists"""
        new_reading = {
            "latitude": 22.5726,
            "longitude": 88.3639,
            "decibel_level": 78.5,
            "location_name": "TEST_Kolkata"
        }
        
        # Create
        create_response = requests.post(
            f"{BASE_URL}/api/noise-readings",
            json=new_reading
        )
        assert create_response.status_code == 200
        
        created = create_response.json()
        assert created["latitude"] == new_reading["latitude"]
        assert created["longitude"] == new_reading["longitude"]
        assert created["decibel_level"] == new_reading["decibel_level"]
        assert created["location_name"] == new_reading["location_name"]
        assert "id" in created
        assert "timestamp" in created
        assert "_id" not in created
        
        # Verify persistence by fetching all readings
        get_response = requests.get(f"{BASE_URL}/api/noise-readings")
        assert get_response.status_code == 200
        all_readings = get_response.json()
        
        # Check our reading exists
        found = any(r["id"] == created["id"] for r in all_readings)
        assert found, "Created reading not found in GET response"
        
        print(f"✓ Created and verified reading: {created['id']}")


class TestLocations:
    """Location aggregation endpoint"""
    
    def test_get_locations_aggregated_data(self):
        """Verify /api/locations returns aggregated data with avg dB"""
        response = requests.get(f"{BASE_URL}/api/locations")
        assert response.status_code == 200
        
        data = response.json()
        assert isinstance(data, list)
        assert len(data) >= 12, f"Expected at least 12 locations, got {len(data)}"
        
        # Verify structure
        sample = data[0]
        assert "name" in sample
        assert "latitude" in sample
        assert "longitude" in sample
        assert "avg_db" in sample
        assert "readings_count" in sample
        
        # Verify avg_db is calculated
        assert isinstance(sample["avg_db"], (int, float))
        assert sample["avg_db"] > 0
        assert sample["readings_count"] > 0
        
        print(f"✓ GET /api/locations returned {len(data)} locations")
        print(f"  Sample: {sample['name']} - {sample['avg_db']} dB avg ({sample['readings_count']} readings)")


class TestPredictions:
    """AI noise prediction endpoint"""
    
    def test_predict_noise_with_valid_location(self):
        """Test AI prediction for a location with historical data"""
        # Use Kolkata coordinates (has seeded data)
        prediction_request = {
            "latitude": 22.5260,
            "longitude": 88.3445
        }
        
        response = requests.post(
            f"{BASE_URL}/api/predict-noise",
            json=prediction_request
        )
        assert response.status_code == 200
        
        data = response.json()
        assert "location_name" in data
        assert "predictions" in data
        assert "summary" in data
        assert "risk_level" in data
        
        # Verify predictions structure (24 hours)
        predictions = data["predictions"]
        assert isinstance(predictions, list)
        assert len(predictions) == 24, f"Expected 24 hourly predictions, got {len(predictions)}"
        
        # Verify prediction format
        sample_pred = predictions[0]
        assert "hour" in sample_pred
        assert "label" in sample_pred
        assert "predicted_db" in sample_pred
        assert isinstance(sample_pred["predicted_db"], (int, float))
        
        # Verify risk level
        assert data["risk_level"] in ["low", "moderate", "high", "extreme", "unknown"]
        
        print(f"✓ AI prediction successful for {data['location_name']}")
        print(f"  Risk level: {data['risk_level']}")
        print(f"  Summary: {data['summary'][:80]}...")
    
    def test_predict_noise_with_no_data_location(self):
        """Test prediction for location with no historical data"""
        prediction_request = {
            "latitude": 0.0,
            "longitude": 0.0
        }
        
        response = requests.post(
            f"{BASE_URL}/api/predict-noise",
            json=prediction_request
        )
        assert response.status_code == 200
        
        data = response.json()
        assert data["location_name"] == "Unknown Area"
        assert data["predictions"] == []
        assert "No historical data" in data["summary"]
        
        print(f"✓ Prediction handled no-data case correctly")


class TestComplaints:
    """Complaint sending and history"""
    
    def test_send_complaint_email(self):
        """Test sending complaint email via SendGrid"""
        complaint = {
            "authority_email": "test@example.com",
            "latitude": 22.5726,
            "longitude": 88.3639,
            "decibel_level": 92.5,
            "timestamp": "2026-01-15T10:30:00Z",
            "location_name": "TEST_Howrah Bridge"
        }
        
        response = requests.post(
            f"{BASE_URL}/api/send-complaint",
            json=complaint
        )
        
        # SendGrid might fail in test env, check for both success and error
        if response.status_code == 200:
            data = response.json()
            assert data["status"] == "success"
            assert "message" in data
            print(f"✓ Complaint email sent successfully")
        else:
            # If SendGrid fails, it should return 500 with detail
            assert response.status_code == 500
            data = response.json()
            assert "detail" in data
            print(f"⚠ SendGrid failed (expected in test env): {data['detail']}")
    
    def test_get_complaints_history(self):
        """Test retrieving complaint history"""
        response = requests.get(f"{BASE_URL}/api/complaints")
        assert response.status_code == 200
        
        data = response.json()
        assert isinstance(data, list)
        
        if len(data) > 0:
            # Verify structure
            sample = data[0]
            assert "id" in sample
            assert "authority_email" in sample
            assert "decibel_level" in sample
            assert "latitude" in sample
            assert "longitude" in sample
            assert "status" in sample
            assert "sent_at" in sample
            assert "_id" not in sample
            
            print(f"✓ GET /api/complaints returned {len(data)} complaints")
        else:
            print(f"✓ GET /api/complaints returned empty list (no complaints yet)")


@pytest.fixture
def api_client():
    """Shared requests session"""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session
