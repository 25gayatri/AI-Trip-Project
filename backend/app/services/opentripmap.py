import httpx
import asyncio
from typing import Dict, List, Optional
from backend.app.config import settings

class OpenTripMapService:
    # Categories mapped to OpenTripMap "kinds"
    KINDS_MAPPING = {
        "Beaches": "beaches",
        "Temples": "religion",
        "Museums": "museums",
        "Parks": "gardens_and_parks,nature_reserves",
        "Waterfalls": "waterfalls",
        "Historical Places": "historic,monuments",
        "Adventure": "amusements",
        "Shopping": "shops,markets",
        "Lakes": "lakes,water"
    }

    @staticmethod
    async def get_places_by_radius(lat: float, lon: float, category: str, limit: int = 100, radius: int = 50000) -> List[Dict]:
        """
        Fetch attractions in a radius of lat, lon filtered by category.
        """
        if not settings.OPENTRIPMAP_API_KEY:
            return []

        kinds = OpenTripMapService.KINDS_MAPPING.get(category, "interesting_places")
        url = "https://api.opentripmap.com/0.1/en/places/radius"
        params = {
            "radius": radius,
            "lon": lon,
            "lat": lat,
            "kinds": kinds,
            "limit": limit,
            "apikey": settings.OPENTRIPMAP_API_KEY
        }

        # Log the raw request URL and parameters
        print(f"[OPENTRIPMAP API REQUEST] URL: {url} | Params: {params}")

        try:
            # Increase client timeout to 30.0 to prevent timeouts
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.get(url, params=params)
                response.raise_for_status()
                data = response.json()
                
                places = []
                features = data.get("features", [])
                
                # Log raw API response details
                print(f"[OPENTRIPMAP API RESPONSE] URL: {url} | Features returned: {len(features)} | Radius: {radius} | Limit: {limit} | Kinds: {kinds}")
                
                # Filter features that have a valid name or non-empty name property first, limiting to top 30
                valid_features = []
                for f in features:
                    name = f.get("properties", {}).get("name")
                    if name and name.strip():
                        valid_features.append(f)
                
                valid_features = valid_features[:15]
                
                # Fetch details using a semaphore to avoid socket exhaustion and 429s
                sem = asyncio.Semaphore(3)
                
                async def fetch_details_with_sem(xid):
                    async with sem:
                        return await OpenTripMapService.get_place_details(xid)
                
                tasks = []
                for feature in valid_features:
                    xid = feature.get("properties", {}).get("xid")
                    if xid:
                        tasks.append(fetch_details_with_sem(xid))
                
                detailed_results = await asyncio.gather(*tasks)
                
                for feature, details in zip(valid_features, detailed_results):
                    if not details:
                        continue
                    
                    properties = feature.get("properties", {})
                    geometry = feature.get("geometry", {})
                    
                    places.append({
                        "name": properties.get("name") or details.get("name") or "Unknown Attraction",
                        "xid": properties.get("xid"),
                        "category": category,
                        "lat": geometry.get("coordinates", [lon, lat])[1],
                        "lon": geometry.get("coordinates", [lon, lat])[0],
                        "distance": properties.get("dist", 0),
                        "image": details.get("preview", {}).get("source") if details.get("preview") else None,
                        "description": details.get("wikipedia_extracts", {}).get("text") or details.get("info", {}).get("descr") or "No description available.",
                        "rating": properties.get("rate") or details.get("rate") or 1,
                        "wikipedia": details.get("wikipedia", "")
                    })
                
                return places
        except Exception as e:
            print(f"OpenTripMap radius search error: {e}")
        return []

    @staticmethod
    async def get_place_details(xid: str) -> Optional[Dict]:
        """
        Get detailed information for a specific attraction.
        """
        if not settings.OPENTRIPMAP_API_KEY:
            return None
        
        url = f"https://api.opentripmap.com/0.1/en/places/xid/{xid}"
        params = {
            "apikey": settings.OPENTRIPMAP_API_KEY
        }
        
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(url, params=params)
                response.raise_for_status()
                return response.json()
        except Exception as e:
            print(f"OpenTripMap details error for {xid}: {e}")
        return None
