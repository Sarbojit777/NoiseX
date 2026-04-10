from fastapi import FastAPI, APIRouter, HTTPException, BackgroundTasks
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import random
import json

IST = timezone(timedelta(hours=5, minutes=30))

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Config
SENDGRID_API_KEY = os.environ.get('SENDGRID_API_KEY', '')
SENDER_EMAIL = os.environ.get('SENDER_EMAIL', '')
EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', '')

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# --- Models ---
class NoiseReadingCreate(BaseModel):
    latitude: float
    longitude: float
    decibel_level: float
    location_name: Optional[str] = ""


class ComplaintRequest(BaseModel):
    authority_email: str
    latitude: float
    longitude: float
    decibel_level: float
    timestamp: str
    location_name: Optional[str] = ""


class PredictionRequest(BaseModel):
    latitude: float
    longitude: float


# --- Seed Demo Data ---
async def seed_demo_data():
    count = await db.noise_readings.count_documents({})
    if count > 0:
        logger.info(f"Demo data exists ({count} readings)")
        return

    locations = [
        {"name": "Kalighat, Kolkata", "lat": 22.5260, "lng": 88.3445},
        {"name": "Park Street, Kolkata", "lat": 22.5519, "lng": 88.3518},
        {"name": "Salt Lake, Kolkata", "lat": 22.5800, "lng": 88.4133},
        {"name": "Howrah Bridge, Kolkata", "lat": 22.5851, "lng": 88.3468},
        {"name": "Marine Drive, Mumbai", "lat": 18.9440, "lng": 72.8237},
        {"name": "Andheri West, Mumbai", "lat": 19.1364, "lng": 72.8296},
        {"name": "Connaught Place, Delhi", "lat": 28.6315, "lng": 77.2167},
        {"name": "Chandni Chowk, Delhi", "lat": 28.6507, "lng": 77.2334},
        {"name": "MG Road, Bangalore", "lat": 12.9757, "lng": 77.6066},
        {"name": "Koramangala, Bangalore", "lat": 12.9352, "lng": 77.6245},
        {"name": "T Nagar, Chennai", "lat": 13.0418, "lng": 80.2341},
        {"name": "Anna Nagar, Chennai", "lat": 13.0850, "lng": 80.2101},
    ]

    readings = []
    now = datetime.now(timezone.utc)

    for loc in locations:
        for day_offset in range(7):
            for hour in range(0, 24, 2):
                ts = now - timedelta(days=day_offset, hours=24 - hour)

                if 0 <= hour < 6:
                    base_db = random.uniform(35, 50)
                elif 6 <= hour < 9:
                    base_db = random.uniform(65, 85)
                elif 9 <= hour < 12:
                    base_db = random.uniform(55, 75)
                elif 12 <= hour < 14:
                    base_db = random.uniform(60, 80)
                elif 14 <= hour < 17:
                    base_db = random.uniform(55, 75)
                elif 17 <= hour < 21:
                    base_db = random.uniform(70, 95)
                else:
                    base_db = random.uniform(45, 60)

                if "Chandni Chowk" in loc["name"] or "Howrah Bridge" in loc["name"]:
                    base_db = min(base_db + random.uniform(5, 15), 110)
                elif "Marine Drive" in loc["name"] or "Salt Lake" in loc["name"]:
                    base_db = max(base_db - random.uniform(3, 8), 30)

                readings.append({
                    "id": str(uuid.uuid4()),
                    "latitude": round(loc["lat"] + random.uniform(-0.005, 0.005), 6),
                    "longitude": round(loc["lng"] + random.uniform(-0.005, 0.005), 6),
                    "decibel_level": round(base_db, 1),
                    "timestamp": ts.isoformat(),
                    "location_name": loc["name"]
                })

    if readings:
        await db.noise_readings.insert_many(readings)
    logger.info(f"Seeded {len(readings)} demo noise readings")


# --- Endpoints ---
@api_router.get("/health")
async def health():
    return {"status": "healthy", "service": "decibel-watch-api"}


@api_router.post("/noise-readings")
async def create_noise_reading(reading: NoiseReadingCreate):
    doc = {
        "id": str(uuid.uuid4()),
        "latitude": reading.latitude,
        "longitude": reading.longitude,
        "decibel_level": reading.decibel_level,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "location_name": reading.location_name or ""
    }
    await db.noise_readings.insert_one(doc)
    doc.pop('_id', None)
    return doc


@api_router.get("/noise-readings")
async def get_noise_readings():
    readings = await db.noise_readings.find({}, {"_id": 0}).to_list(5000)
    return readings


@api_router.get("/locations")
async def get_locations():
    pipeline = [
        {"$group": {
            "_id": "$location_name",
            "latitude": {"$avg": "$latitude"},
            "longitude": {"$avg": "$longitude"},
            "avg_db": {"$avg": "$decibel_level"},
            "count": {"$sum": 1}
        }},
        {"$match": {"_id": {"$ne": ""}}},
        {"$sort": {"count": -1}}
    ]
    results = await db.noise_readings.aggregate(pipeline).to_list(100)
    return [
        {
            "name": r["_id"],
            "latitude": round(r["latitude"], 6),
            "longitude": round(r["longitude"], 6),
            "avg_db": round(r["avg_db"], 1),
            "readings_count": r["count"]
        }
        for r in results
    ]


@api_router.post("/send-complaint")
async def send_complaint(request: ComplaintRequest):
    # Convert timestamp to IST for display
    ist_now = datetime.now(IST)
    ist_sent_at = ist_now.strftime('%d %B %Y, %I:%M:%S %p IST')

    # Try to convert incoming timestamp to IST if it's ISO format
    display_timestamp = request.timestamp
    try:
        parsed = datetime.fromisoformat(request.timestamp.replace('Z', '+00:00'))
        display_timestamp = parsed.astimezone(IST).strftime('%d %B %Y, %I:%M:%S %p IST')
    except (ValueError, AttributeError):
        # Already formatted (e.g., from frontend IST string), use as-is
        pass

    # Always save the complaint first
    complaint_doc = {
        "id": str(uuid.uuid4()),
        "authority_email": request.authority_email,
        "latitude": request.latitude,
        "longitude": request.longitude,
        "decibel_level": request.decibel_level,
        "timestamp": display_timestamp,
        "location_name": request.location_name or "",
        "status": "pending",
        "sent_at": datetime.now(timezone.utc).isoformat(),
        "sent_at_ist": ist_sent_at
    }

    try:
        from sendgrid import SendGridAPIClient
        from sendgrid.helpers.mail import Mail

        severity = "EXTREME DANGER" if request.decibel_level > 85 else "WARNING"

        html_content = f"""<html><body style="font-family:monospace;background:#fff;color:#0A0A0A;padding:20px;">
<div style="border:2px solid #0A0A0A;padding:24px;max-width:600px;">
<h1 style="color:{'#FF3B30' if request.decibel_level > 85 else '#FFCC00'};margin:0 0 16px 0;font-size:24px;">
NOISE POLLUTION ALERT - {severity}</h1>
<hr style="border:1px solid #0A0A0A;"/>
<table style="width:100%;font-size:16px;border-collapse:collapse;">
<tr><td style="padding:8px 0;"><strong>Sound Level:</strong></td>
<td style="font-size:24px;font-weight:bold;color:{'#FF3B30' if request.decibel_level > 85 else '#FFCC00'};">
{request.decibel_level:.1f} dB</td></tr>
<tr><td style="padding:8px 0;"><strong>Timestamp (IST):</strong></td><td>{display_timestamp}</td></tr>
<tr><td style="padding:8px 0;"><strong>Latitude:</strong></td><td>{request.latitude:.6f}</td></tr>
<tr><td style="padding:8px 0;"><strong>Longitude:</strong></td><td>{request.longitude:.6f}</td></tr>
<tr><td style="padding:8px 0;"><strong>Location:</strong></td><td>{request.location_name or 'N/A'}</td></tr>
</table>
<hr style="border:1px solid #0A0A0A;"/>
<p style="font-size:14px;">This is an automated noise pollution complaint generated by Decibel Watch.
The recorded noise level exceeds the recommended safety threshold.
Please investigate and take appropriate action.</p>
<p style="font-size:12px;color:#52525B;">
<a href="https://maps.google.com/?q={request.latitude},{request.longitude}">View on Google Maps</a></p>
</div></body></html>"""

        message = Mail(
            from_email=SENDER_EMAIL,
            to_emails=request.authority_email,
            subject=f"Noise Pollution Alert: {request.decibel_level:.1f} dB - {request.location_name or 'Unknown'}",
            html_content=html_content
        )

        sg = SendGridAPIClient(SENDGRID_API_KEY)
        sg.send(message)
        complaint_doc["status"] = "sent"

    except Exception as e:
        logger.warning(f"Email delivery failed: {str(e)}")
        complaint_doc["status"] = "saved"

    await db.complaints.insert_one(complaint_doc)
    complaint_doc.pop('_id', None)

    if complaint_doc["status"] == "sent":
        return {"status": "success", "message": "Complaint email sent successfully"}
    else:
        return {"status": "partial", "message": "Complaint recorded. Email delivery failed - please verify SendGrid sender email is verified."}


@api_router.get("/complaints")
async def get_complaints():
    complaints = await db.complaints.find({}, {"_id": 0}).sort("sent_at", -1).to_list(100)
    return complaints


@api_router.post("/predict-noise")
async def predict_noise(request: PredictionRequest):
    try:
        lat_range = 0.045
        lng_range = 0.045

        readings = await db.noise_readings.find({
            "latitude": {"$gte": request.latitude - lat_range, "$lte": request.latitude + lat_range},
            "longitude": {"$gte": request.longitude - lng_range, "$lte": request.longitude + lng_range}
        }, {"_id": 0}).to_list(500)

        if not readings:
            return {
                "location_name": "Unknown Area",
                "predictions": [],
                "summary": "No historical data available for this location.",
                "risk_level": "unknown"
            }

        location_name = readings[0].get('location_name', 'Unknown Area')

        data_lines = []
        for r in readings[:80]:
            data_lines.append(f"Time: {r.get('timestamp', 'N/A')}, Level: {r.get('decibel_level', 0):.1f} dB")
        data_summary = "\n".join(data_lines)

        from emergentintegrations.llm.chat import LlmChat, UserMessage

        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"prediction-{uuid.uuid4()}",
            system_message="""You are a noise pollution analysis expert. Analyze historical noise data and predict future noise levels.
Respond ONLY with valid JSON (no markdown, no code blocks, no extra text). Use this exact format:
{"location_name":"area name","predictions":[{"hour":0,"label":"12 AM","predicted_db":45},{"hour":1,"label":"1 AM","predicted_db":42}],"summary":"Brief analysis","risk_level":"low"}
Include all 24 hours (0-23). risk_level must be one of: low, moderate, high, extreme."""
        ).with_model("openai", "gpt-4.1-mini")

        user_msg = UserMessage(
            text=f"Analyze historical noise data near ({request.latitude:.4f}, {request.longitude:.4f}) - {location_name}:\n\n{data_summary}\n\nPredict noise levels (dB) for each hour (0-23) of a typical day. Return ONLY valid JSON."
        )

        response = await chat.send_message(user_msg)

        response_text = response.strip()
        if response_text.startswith("```"):
            lines = response_text.split("\n")
            response_text = "\n".join(lines[1:-1])
            if response_text.startswith("json"):
                response_text = response_text[4:]

        result = json.loads(response_text)
        return result

    except Exception as e:
        logger.warning(f"AI prediction failed, using fallback: {str(e)}")

        if not readings:
            raise HTTPException(status_code=500, detail="No data available")

        avg_db = sum(r.get('decibel_level', 50) for r in readings) / len(readings)
        hour_labels = ["12 AM", "1 AM", "2 AM", "3 AM", "4 AM", "5 AM", "6 AM", "7 AM",
                       "8 AM", "9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM",
                       "4 PM", "5 PM", "6 PM", "7 PM", "8 PM", "9 PM", "10 PM", "11 PM"]

        predictions = []
        for h in range(24):
            if 0 <= h < 6:
                factor = 0.6
            elif 6 <= h < 9:
                factor = 1.15
            elif 9 <= h < 12:
                factor = 0.9
            elif 12 <= h < 14:
                factor = 0.95
            elif 14 <= h < 17:
                factor = 0.85
            elif 17 <= h < 21:
                factor = 1.2
            else:
                factor = 0.7

            predicted = round(avg_db * factor + random.uniform(-3, 3), 1)
            predictions.append({"hour": h, "label": hour_labels[h], "predicted_db": predicted})

        risk = "extreme" if avg_db > 85 else "high" if avg_db > 70 else "moderate" if avg_db > 50 else "low"

        return {
            "location_name": location_name,
            "predictions": predictions,
            "summary": f"Based on {len(readings)} readings, avg noise is {avg_db:.1f} dB. Peak noise expected during morning and evening rush hours.",
            "risk_level": risk
        }


# --- App Setup ---
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    await seed_demo_data()


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
