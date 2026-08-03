import httpx
from typing import Dict, List, Optional, Any
from backend.app.config import settings

class GeoapifyService:
    @staticmethod
    async def geocode(city_name: str) -> Optional[Dict[str, Any]]:
        """
        Geocode a location text to retrieve latitude and longitude, country, state.
        """
        if not settings.GEOAPIFY_API_KEY:
            return None
        
        url = "https://api.geoapify.com/v1/geocode/search"
        params = {
            "text": city_name,
            "apiKey": settings.GEOAPIFY_API_KEY
        }
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(url, params=params)
                response.raise_for_status()
                data = response.json()
                
                if data.get("features"):
                    feature = data["features"][0]
                    coordinates = feature["geometry"]["coordinates"]
                    properties = feature.get("properties", {})
                    # Geoapify returns [lon, lat]
                    return {
                        "lon": coordinates[0],
                        "lat": coordinates[1],
                        "country": properties.get("country"),
                        "state": properties.get("state"),
                        "city": properties.get("city") or properties.get("town") or properties.get("village")
                    }
        except Exception as e:
            print(f"Geoapify geocoding error: {e}")
        return None

    @staticmethod
    async def get_places(lat: float, lon: float, categories: str, limit: int = 50, radius: int = 50000) -> List[Dict]:
        """
        Find nearby places based on category and proximity (hotels, restaurants, hospitals, petrol, ATMs).
        """
        if not settings.GEOAPIFY_API_KEY:
            return []
        
        url = "https://api.geoapify.com/v2/places"
        params = {
            "categories": categories,
            "filter": f"circle:{lon},{lat},{radius}",
            "bias": f"proximity:{lon},{lat}",
            "limit": limit,
            "apiKey": settings.GEOAPIFY_API_KEY
        }
        
        # Log the raw request URL and parameters
        print(f"[GEOAPIFY API REQUEST] URL: {url} | Params: {params}")
        
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.get(url, params=params)
                response.raise_for_status()
                data = response.json()
                
                results = []
                features = data.get("features", [])
                
                # Log number of places returned
                print(f"[GEOAPIFY API RESPONSE] URL: {url} | Features returned: {len(features)}")
                
                for feature in features:
                    properties = feature.get("properties", {})
                    geometry = feature.get("geometry", {})
                    name = properties.get("name") or properties.get("street") or "Unknown Name"
                    results.append({
                        "name": name,
                        "category": categories,
                        "lat": geometry.get("coordinates", [lon, lat])[1],
                        "lon": geometry.get("coordinates", [lon, lat])[0],
                        "address": properties.get("formatted", ""),
                        "distance": properties.get("distance", 0),
                        "place_id": properties.get("place_id", "")
                    })
                return results
        except Exception as e:
            print(f"Geoapify places error for categories {categories}: {e}")
        return []

    @staticmethod
    async def get_route(source_lat: float, source_lon: float, dest_lat: float, dest_lon: float) -> Optional[Dict]:
        """
        Get driving route distance and duration between two points.
        """
        if not settings.GEOAPIFY_API_KEY:
            return None
        
        url = "https://api.geoapify.com/v1/routing"
        params = {
            "waypoints": f"{source_lat},{source_lon}|{dest_lat},{dest_lon}",
            "mode": "drive",
            "apiKey": settings.GEOAPIFY_API_KEY
        }
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(url, params=params)
                response.raise_for_status()
                data = response.json()
                
                if data.get("features"):
                    feature = data["features"][0]
                    properties = feature.get("properties", {})
                    return {
                        "distance_meters": properties.get("distance", 0),
                        "distance_km": round(properties.get("distance", 0) / 1000, 2),
                        "duration_seconds": properties.get("time", 0),
                        "duration_hours": round(properties.get("time", 0) / 3600, 2),
                        "geometry": feature.get("geometry", {})
                    }
        except Exception as e:
            print(f"Geoapify routing error: {e}")
        return None
