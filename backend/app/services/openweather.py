import httpx
import asyncio
from datetime import datetime
from typing import Dict, List, Optional
from backend.app.config import settings

class OpenWeatherService:
    @staticmethod
    async def get_weather_data(lat: float, lon: float) -> Optional[Dict]:
        """
        Fetch current weather and 5-day forecast from OpenWeather.
        """
        # Validate latitude and longitude
        if lat is None or lon is None:
            print("[OpenWeatherService] Validation failed: lat or lon is None.")
            # Do NOT throw exception, return None
            return None
        try:
            lat_f = float(lat)
            lon_f = float(lon)
            if not (-90 <= lat_f <= 90) or not (-180 <= lon_f <= 180):
                print(f"[OpenWeatherService] Validation failed: Coordinates out of range (lat={lat_f}, lon={lon_f}).")
                return None
        except (TypeError, ValueError) as err:
            print(f"[OpenWeatherService] Validation failed: lat or lon is not a valid number. Error: {err}")
            return None

        if not settings.OPENWEATHER_API_KEY:
            print("[OpenWeatherService] OpenWeather API Key is not configured.")
            return None

        current_url = "https://api.openweathermap.org/data/2.5/weather"
        forecast_url = "https://api.openweathermap.org/data/2.5/forecast"
        
        params = {
            "lat": lat_f,
            "lon": lon_f,
            "units": "metric",
            "appid": settings.OPENWEATHER_API_KEY
        }

        # Log complete request URLs
        current_request_url = f"{current_url}?lat={lat_f}&lon={lon_f}&units=metric&appid={settings.OPENWEATHER_API_KEY}"
        forecast_request_url = f"{forecast_url}?lat={lat_f}&lon={lon_f}&units=metric&appid={settings.OPENWEATHER_API_KEY}"
        print(f"[OpenWeatherService] Weather Request URL (Current): {current_request_url}")
        print(f"[OpenWeatherService] Weather Request URL (Forecast): {forecast_request_url}")

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                # Run both requests concurrently
                current_task = client.get(current_url, params=params)
                forecast_task = client.get(forecast_url, params=params)
                
                current_res, forecast_res = await asyncio.gather(current_task, forecast_task)
                
                # Log response status and bodies
                print(f"[OpenWeatherService] Weather Response (Current) status: {current_res.status_code}")
                print(f"[OpenWeatherService] Weather Response (Current) body: {current_res.text}")
                print(f"[OpenWeatherService] Weather Response (Forecast) status: {forecast_res.status_code}")
                print(f"[OpenWeatherService] Weather Response (Forecast) body: {forecast_res.text}")

                current_res.raise_for_status()
                forecast_res.raise_for_status()
                
                current_data = current_res.json()
                forecast_data = forecast_res.json()

                # Process current weather
                current = {
                    "temp": current_data.get("main", {}).get("temp"),
                    "feels_like": current_data.get("main", {}).get("feels_like"),
                    "humidity": current_data.get("main", {}).get("humidity"),
                    "wind_speed": current_data.get("wind", {}).get("speed"),
                    "rain": current_data.get("rain", {}).get("1h", 0) if "rain" in current_data else 0,
                    "description": current_data.get("weather", [{}])[0].get("description", "clear sky"),
                    "icon": current_data.get("weather", [{}])[0].get("icon", "01d"),
                    "pressure": current_data.get("main", {}).get("pressure"),
                    "visibility": current_data.get("visibility"),
                    "sunrise": current_data.get("sys", {}).get("sunrise"),
                    "sunset": current_data.get("sys", {}).get("sunset"),
                    "city_name": current_data.get("name")
                }

                # Group 3-hour forecasts by day
                daily_forecasts = {}
                for item in forecast_data.get("list", []):
                    dt_txt = item.get("dt_txt", "") # Format: "YYYY-MM-DD HH:MM:SS"
                    date_key = dt_txt.split(" ")[0] if dt_txt else ""
                    
                    if not date_key:
                        continue
                    
                    if date_key not in daily_forecasts:
                        daily_forecasts[date_key] = []
                    
                    daily_forecasts[date_key].append(item)
                
                # Create daily summaries (avg temp, descriptions, rain percentage)
                forecast_summary = []
                for date_key, items in sorted(daily_forecasts.items())[:5]: # Next 5 days
                    temps = [it.get("main", {}).get("temp", 0) for it in items]
                    humidities = [it.get("main", {}).get("humidity", 0) for it in items]
                    winds = [it.get("wind", {}).get("speed", 0) for it in items]
                    rains = [it.get("pop", 0) * 100 for it in items] # pop is probability of precipitation (0 to 1)

                    avg_temp = round(sum(temps) / len(temps), 1)
                    avg_humidity = round(sum(humidities) / len(humidities), 1)
                    avg_wind = round(sum(winds) / len(winds), 1)
                    max_rain_prob = round(max(rains), 1) if rains else 0
                    
                    # Take the description from midday (approx 12:00:00) or default to the middle element
                    mid_idx = len(items) // 2
                    for i, it in enumerate(items):
                        if "12:00:00" in it.get("dt_txt", ""):
                            mid_idx = i
                            break
                    
                    main_weather = items[mid_idx].get("weather", [{}])[0]

                    # Parse date to weekday name
                    parsed_dt = datetime.strptime(date_key, "%Y-%m-%d")
                    day_name = parsed_dt.strftime("%A")
                    short_date = parsed_dt.strftime("%b %d")

                    forecast_summary.append({
                        "date": date_key,
                        "day": day_name,
                        "short_date": short_date,
                        "temp": avg_temp,
                        "humidity": avg_humidity,
                        "wind_speed": avg_wind,
                        "rain_probability": max_rain_prob,
                        "description": main_weather.get("description", "clear sky"),
                        "icon": main_weather.get("icon", "01d")
                    })

                return {
                    "current": current,
                    "forecast": forecast_summary
                }
        except Exception as e:
            print(f"OpenWeather service error: {e}")
        return None
