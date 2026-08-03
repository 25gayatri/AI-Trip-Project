from typing import Dict, Any, Optional
from sqlalchemy.orm import Session
from backend.app.services.openweather import OpenWeatherService
from backend.app.models.models import WeatherCache

class WeatherService:
    @staticmethod
    async def get_weather(db: Session, trip_id: str, destination: str, lat: float, lon: float) -> Optional[Dict]:
        """
        Retrieves weather data. Checks WeatherCache first, then queries OpenWeatherService,
        saves the forecast to WeatherCache in PostgreSQL, and returns it.
        """
        # Validate destination name
        if not destination or not destination.strip():
            print("[WeatherService] Validation failed: destination is empty.")
            return None

        # Validate coordinates
        if lat is None or lon is None:
            print("[WeatherService] Validation failed: lat or lon is None.")
            return None
        try:
            lat_f = float(lat)
            lon_f = float(lon)
        except (TypeError, ValueError) as err:
            print(f"[WeatherService] Validation failed: Coordinates are not valid numbers: {err}")
            return None

        # Log details
        print(f"[WeatherService] Querying weather for Trip ID: {trip_id} | Destination: {destination} | Latitude: {lat_f} | Longitude: {lon_f}")

        # 1. Check database cache
        cache = db.query(WeatherCache).filter(WeatherCache.trip_id == trip_id).first()
        if cache:
            print(f"[Database Cache Hit] Weather cache HIT for trip: {trip_id}")
            return cache.data

        print(f"[Database Cache Miss] Weather cache MISS for trip: {trip_id}")

        # 2. Fetch from OpenWeather API
        print(f"[WeatherService] Cache miss, fetching weather for: {destination} ({lat_f}, {lon_f})")
        data = await OpenWeatherService.get_weather_data(lat_f, lon_f)
        if not data:
            return None

        # 3. Store in WeatherCache table
        try:
            new_cache = WeatherCache(
                trip_id=trip_id,
                destination=destination,
                data=data
            )
            db.add(new_cache)
            db.commit()
            db.refresh(new_cache)
            print(f"[WeatherService] Weather data cached in DB. ID: {new_cache.id}")
        except Exception as e:
            print(f"[WeatherService] Caching failed: {e}")
            db.rollback()

        return data
