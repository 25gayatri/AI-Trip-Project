import httpx
from typing import Dict, List, Any, Optional
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import and_
from backend.app.config import settings
from backend.app.models.models import ScrapedData

class ImageService:
    @staticmethod
    def get_intelligent_query(destination: str, country: Optional[str] = None, state: Optional[str] = None) -> str:
        """
        Maps user-entered destination names to highly relevant, scenic tourism search queries.
        Includes destination, country, state, and tourism category keywords.
        """
        dest_clean = destination.strip()
        
        # If country or state is not provided, fall back to known mappings
        if not country or not state:
            dest_lower = dest_clean.lower()
            if "mumbai" in dest_lower:
                return "Mumbai India Maharashtra Gateway of India"
            elif "kerala" in dest_lower:
                return "Kerala India Backwaters"
            elif "goa" in dest_lower:
                return "Goa India Beach"
            elif "paris" in dest_lower:
                return "Paris France Eiffel Tower Tourism"
            elif "london" in dest_lower:
                return "London United Kingdom Big Ben Tourism"
            elif "dubai" in dest_lower:
                return "Dubai UAE Burj Khalifa Tourism"
            elif "jaipur" in dest_lower:
                return "Jaipur India Rajasthan Hawa Mahal Palace Tourism"
            elif "agra" in dest_lower:
                return "Agra India Uttar Pradesh Taj Mahal Tourism"
            elif "manali" in dest_lower:
                return "Manali India Himachal Pradesh Snow Mountains Tourism"
            elif "delhi" in dest_lower:
                return "Delhi India Red Fort Tourism"
            
        # Formulate query using: Destination Country State Tourism
        parts = [dest_clean]
        if country and country.lower() not in dest_clean.lower():
            parts.append(country)
        if state and state.lower() not in dest_clean.lower() and (not country or state.lower() != country.lower()):
            parts.append(state)
            
        # Add sightseeing/tourism suffix to query
        dest_lower = dest_clean.lower()
        if "goa" in dest_lower:
            parts.append("Beach")
        elif "kerala" in dest_lower:
            parts.append("Backwaters")
        elif "mumbai" in dest_lower:
            parts.append("Gateway of India")
        elif "paris" in dest_lower:
            parts.append("Eiffel Tower")
        elif "london" in dest_lower:
            parts.append("Big Ben")
        elif "dubai" in dest_lower:
            parts.append("Burj Khalifa")
        elif "jaipur" in dest_lower:
            parts.append("Hawa Mahal")
        elif "agra" in dest_lower:
            parts.append("Taj Mahal")
        else:
            parts.append("Tourism")
            
        return " ".join(parts)

    @staticmethod
    async def search_pexels(query: str) -> Optional[Dict[str, Any]]:
        """
        Queries Pexels API and returns the sorted list of high-res landscape images.
        """
        if not settings.PEXELS_API_KEY:
            return None

        url = "https://api.pexels.com/v1/search"
        headers = {"Authorization": settings.PEXELS_API_KEY}
        params = {"query": query, "per_page": 15}

        # Log Pexels Request
        print(f"[Pexels Request] URL={url} | Params={{'query': '{query}', 'per_page': 15}}")

        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(url, headers=headers, params=params)
                # Log Pexels Response
                print(f"[Pexels Response] Status={res.status_code} | Body={res.text[:300]}")
                
                if res.status_code != 200:
                    print(f"[Pexels Search] Error: Received status code {res.status_code}")
                    return None
                
                data = res.json()
                photos = data.get("photos", [])
                if not photos:
                    return None

                # Filter landscape format (width > height)
                landscape_photos = [p for p in photos if p.get("width", 0) > p.get("height", 0)]
                if not landscape_photos:
                    landscape_photos = photos

                # Sort by highest-resolution (width * height) descending
                landscape_photos.sort(key=lambda p: p.get("width", 0) * p.get("height", 0), reverse=True)

                # Hero image is the top resolution landscape
                hero_image = landscape_photos[0]["src"]["large2x"]
                
                # Gallery images (up to 5)
                gallery = [p["src"]["large2x"] for p in landscape_photos[1:6]]
                if len(gallery) < 5:
                    for p in landscape_photos:
                        img = p["src"]["large2x"]
                        if img not in gallery and img != hero_image:
                            gallery.append(img)
                        if len(gallery) >= 5:
                            break

                return {
                    "heroImage": hero_image,
                    "gallery": gallery,
                    "photographer": landscape_photos[0].get("photographer", "Pexels User"),
                    "source": "pexels"
                }
        except Exception as e:
            print(f"[Pexels Search] Exception: {e}")
        return None

    @staticmethod
    async def search_pixabay(query: str) -> Optional[Dict[str, Any]]:
        """
        Queries Pixabay API and returns sorted list of high-res landscape images.
        """
        if not settings.PIXABAY_API_KEY:
            return None

        url = "https://pixabay.com/api/"
        params = {
            "key": settings.PIXABAY_API_KEY,
            "q": query,
            "image_type": "photo",
            "per_page": 15
        }

        # Log Pixabay Request
        print(f"[Pixabay Request] URL={url} | Params={{'q': '{query}', 'image_type': 'photo'}}")

        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(url, params=params)
                # Log Pixabay Response
                print(f"[Pixabay Response] Status={res.status_code} | Body={res.text[:300]}")
                
                if res.status_code != 200:
                    print(f"[Pixabay Search] Error: Received status code {res.status_code}")
                    return None

                data = res.json()
                hits = data.get("hits", [])
                if not hits:
                    return None

                # Filter landscape format (imageWidth > imageHeight)
                landscape_hits = [h for h in hits if h.get("imageWidth", 0) > h.get("imageHeight", 0)]
                if not landscape_hits:
                    landscape_hits = hits

                # Sort by highest-resolution (width * height) descending
                landscape_hits.sort(key=lambda h: h.get("imageWidth", 0) * h.get("imageHeight", 0), reverse=True)

                hero_image = landscape_hits[0]["largeImageURL"]
                gallery = [h["largeImageURL"] for h in landscape_hits[1:6]]
                
                for h in landscape_hits:
                    img = h["largeImageURL"]
                    if img not in gallery and img != hero_image:
                        gallery.append(img)
                    if len(gallery) >= 5:
                        break

                return {
                    "heroImage": hero_image,
                    "gallery": gallery,
                    "photographer": landscape_hits[0].get("user", "Pixabay User"),
                    "source": "pixabay"
                }
        except Exception as e:
            print(f"[Pixabay Search] Exception: {e}")
        return None

    @staticmethod
    async def search_images(destination: str, country: Optional[str] = None, state: Optional[str] = None) -> Dict[str, Any]:
        """
        Executes searches following Priority 1 (Pixabay) -> Priority 2 (Pexels) -> Fallback placeholders.
        """
        query = ImageService.get_intelligent_query(destination, country, state)
        print(f"[ImageService] Executing search: Destination='{destination}' | IntelligentQuery='{query}'")

        # 1. Pexels (Priority 1)
        pexels_res = await ImageService.search_pexels(query)
        if pexels_res:
            print(f"[ImageService] Pexels HIT for query: '{query}'")
            return {
                "success": True,
                "url": pexels_res["heroImage"],
                "image_url": pexels_res["heroImage"],
                "photographer": pexels_res["photographer"],
                "source": "pexels",
                "query_used": query,
                "destination": destination,
                "gallery": pexels_res["gallery"]
            }

        # 2. Pixabay (Priority 2)
        pixabay_res = await ImageService.search_pixabay(query)
        if pixabay_res:
            print(f"[ImageService] Pixabay HIT for query: '{query}'")
            return {
                "success": True,
                "url": pixabay_res["heroImage"],
                "image_url": pixabay_res["heroImage"],
                "photographer": pixabay_res["photographer"],
                "source": "pixabay",
                "query_used": query,
                "destination": destination,
                "gallery": pixabay_res["gallery"]
            }

        # 3. Fallback placeholder images
        print(f"[ImageService] API MISS. Using default travel placeholder images.")
        default_hero = "https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1200&auto=format&fit=crop"
        default_gallery = [
            "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=800&auto=format&fit=crop",
            "https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?q=80&w=800&auto=format&fit=crop",
            "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=800&auto=format&fit=crop",
            "https://images.unsplash.com/photo-147651452553-07fb3b4ae5f1?q=80&w=800&auto=format&fit=crop",
            "https://images.unsplash.com/photo-1593693397690-362cb9666fc2?q=80&w=800&auto=format&fit=crop"
        ]
        return {
            "success": True,
            "url": default_hero,
            "image_url": default_hero,
            "photographer": "Default",
            "source": "default",
            "query_used": "Default Fallback",
            "destination": destination,
            "gallery": default_gallery
        }

    @staticmethod
    async def get_destination_images_cached(db: Session, destination: str) -> Dict[str, Any]:
        """
        Retrieves image metadata from PostgreSQL database cache, refetching if expired (>30 days).
        """
        clean_query = destination.strip().lower()
        
        # Check ScrapedData database cache
        cache = db.query(ScrapedData).filter(
            and_(
                ScrapedData.query == clean_query,
                ScrapedData.category == "images"
            )
        ).first()

        now = datetime.utcnow()
        thirty_days_ago = now - timedelta(days=30)

        # Cache for 30 days
        if cache and cache.created_at >= thirty_days_ago:
            print(f"[Database Cache Hit] Global Image cache HIT for query='{clean_query}' (age: {now - cache.created_at})")
            return cache.data

        print(f"[Database Cache Miss] Global Image cache MISS for query='{clean_query}'")

        # Dynamic Geocoding using Geoapify to extract country and state
        country = None
        state = None
        try:
            from backend.app.services.geoapify import GeoapifyService
            geo_info = await GeoapifyService.geocode(destination)
            if geo_info:
                country = geo_info.get("country")
                state = geo_info.get("state")
        except Exception as geo_err:
            print(f"[ImageService] Geocoding failed to extract country/state: {geo_err}")

        # Fetch fresh images
        images = await ImageService.search_images(destination, country, state)

        if cache:
            # Update cache record
            print(f"[ImageService] Updating expired PostgreSQL DB Cache for '{clean_query}'")
            cache.data = images
            cache.created_at = now
        else:
            # Create new cache record
            print(f"[ImageService] Creating new PostgreSQL DB Cache for '{clean_query}'")
            new_cache = ScrapedData(
                query=clean_query,
                category="images",
                data=images,
                created_at=now
            )
            db.add(new_cache)
        
        db.commit()
        return images

    @staticmethod
    async def get_image_for_query(db: Session, query: str, default_category: str = "hotel") -> str:
        """
        Utility endpoint to resolve a single image URL for a query (hotel, attraction, etc.) with caching.
        """
        clean_query = query.strip().lower()
        
        cache = db.query(ScrapedData).filter(
            and_(
                ScrapedData.query == clean_query,
                ScrapedData.category == f"single_img_{default_category}"
            )
        ).first()

        now = datetime.utcnow()
        thirty_days_ago = now - timedelta(days=30)

        if cache and cache.created_at >= thirty_days_ago:
            return cache.url

        # Search APIs
        print(f"[ImageService] Fetching single image for query: '{clean_query}'")
        res = await ImageService.search_pixabay(clean_query)
        if not res:
            res = await ImageService.search_pexels(clean_query)
        
        # Determine image url
        if res and res["heroImage"]:
            img_url = res["heroImage"]
        else:
            # Fallback based on default_category
            if default_category == "hotel":
                img_url = "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=800&auto=format&fit=crop"
            elif default_category == "restaurant":
                img_url = "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?q=80&w=800&auto=format&fit=crop"
            else:
                img_url = "https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=800&auto=format&fit=crop"

        if cache:
            cache.url = img_url
            cache.created_at = now
            try:
                db.commit()
            except Exception:
                db.rollback()
        else:
            try:
                new_cache = ScrapedData(
                    query=clean_query,
                    category=f"single_img_{default_category}",
                    data={"url": img_url},
                    url=img_url,
                    created_at=now
                )
                db.add(new_cache)
                db.commit()
            except Exception as commit_err:
                db.rollback()
                print(f"[ImageService] Concurrency race condition handled for '{clean_query}': {commit_err}")
                existing = db.query(ScrapedData).filter(
                    and_(
                        ScrapedData.query == clean_query,
                        ScrapedData.category == f"single_img_{default_category}"
                    )
                ).first()
                if existing:
                    return existing.url
        
        return img_url
