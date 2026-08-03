from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from backend.app.services.geoapify import GeoapifyService
from backend.app.services.opentripmap import OpenTripMapService
from backend.app.services.scraper import ScraperService
from backend.app.models.models import Hotel, Restaurant, TouristPlace

class PlacesService:
    @staticmethod
    async def get_hotels(db: Session, trip_id: str, city: str, lat: float, lon: float) -> List[Dict[str, Any]]:
        """
        Gets nearby hotels. Queries the local DB first.
        If empty or has less than 10 hotels, clears cache and fetches fresh from Geoapify (limit 50, radius 50000).
        """
        db_hotels = db.query(Hotel).filter(Hotel.trip_id == trip_id).all()
        
        if len(db_hotels) < 10:
            if db_hotels:
                print(f"[PlacesService] Low cached hotels count ({len(db_hotels)}). Rebuilding cache...")
                db.query(Hotel).filter(Hotel.trip_id == trip_id).delete()
                db.commit()
            db_hotels = []

        if db_hotels:
            print(f"[PlacesService] DB Hit for hotels: {len(db_hotels)} found.")
            api_hotels = [
                {
                    "name": h.name,
                    "lat": h.lat,
                    "lon": h.lon,
                    "address": h.address,
                    "distance": h.distance,
                    "price": h.price,
                    "rating": h.rating,
                    "source": h.source
                } for h in db_hotels
            ]
        else:
            print(f"[PlacesService] DB Miss or low cache. Fetching hotels from API for: {city}")
            api_hotels = await GeoapifyService.get_places(lat, lon, "accommodation.hotel", limit=50, radius=50000)
            
            for h in api_hotels:
                h["source"] = "api"
                h["price"] = h.get("price", 0.0)
                h["rating"] = h.get("rating", 4.0)

            # If API results are insufficient (< 3), trigger fallback scraper
            if len(api_hotels) < 3:
                print(f"[PlacesService] API returned insufficient data ({len(api_hotels)} hotels). Running scraper fallback...")
                scraped_hotels = await ScraperService.scrape_hotels(city, trip_id, db)
                
                # Merge scraped results without duplicate names
                existing_names = {h["name"].lower() for h in api_hotels}
                for sh in scraped_hotels:
                    if sh["name"].lower() not in existing_names:
                        api_hotels.append(sh)
                        existing_names.add(sh["name"].lower())

            # Save to DB for future cached hits
            for h in api_hotels:
                exists = db.query(Hotel).filter(Hotel.trip_id == trip_id, Hotel.name == h["name"]).first()
                if not exists:
                    new_hotel = Hotel(
                        trip_id=trip_id,
                        name=h["name"],
                        lat=h["lat"],
                        lon=h["lon"],
                        address=h.get("address", ""),
                        distance=h.get("distance", 0),
                        price=h.get("price", 0.0),
                        rating=h.get("rating", 4.0),
                        source=h.get("source", "api")
                    )
                    db.add(new_hotel)
            db.commit()

        # Enrich with images
        try:
            from backend.app.services.image_service import ImageService
            import asyncio
            tasks = [ImageService.get_image_for_query(db, h["name"], "hotel") for h in api_hotels]
            hotel_images = await asyncio.gather(*tasks)
            for h, img in zip(api_hotels, hotel_images):
                h["image"] = img
        except Exception as e:
            print(f"[PlacesService.get_hotels] Failed to fetch hotel images: {e}")
            for h in api_hotels:
                h["image"] = "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=800&auto=format&fit=crop"

        return api_hotels

    @staticmethod
    async def get_restaurants(db: Session, trip_id: str, city: str, lat: float, lon: float) -> List[Dict[str, Any]]:
        """
        Gets nearby restaurants. Queries the local DB first.
        If empty or has less than 10 restaurants, clears cache and fetches fresh from Geoapify (limit 50, radius 50000).
        """
        db_restaurants = db.query(Restaurant).filter(Restaurant.trip_id == trip_id).all()
        
        if len(db_restaurants) < 10:
            if db_restaurants:
                print(f"[PlacesService] Low cached restaurants count ({len(db_restaurants)}). Rebuilding cache...")
                db.query(Restaurant).filter(Restaurant.trip_id == trip_id).delete()
                db.commit()
            db_restaurants = []

        if db_restaurants:
            print(f"[PlacesService] DB Hit for restaurants: {len(db_restaurants)} found.")
            api_restaurants = [
                {
                    "name": r.name,
                    "lat": r.lat,
                    "lon": r.lon,
                    "address": r.address,
                    "distance": r.distance,
                    "cuisine": r.cuisine,
                    "rating": r.rating,
                    "source": r.source,
                    "image": r.image if hasattr(r, 'image') else None
                } for r in db_restaurants
            ]
        else:
            print(f"[PlacesService] DB Miss or low cache. Fetching restaurants from API for: {city}")
            api_restaurants = await GeoapifyService.get_places(lat, lon, "catering.restaurant", limit=50, radius=50000)

            for r in api_restaurants:
                r["source"] = "api"
                r["cuisine"] = r.get("cuisine", "")
                r["rating"] = r.get("rating", 4.0)

            if len(api_restaurants) < 3:
                print(f"[PlacesService] API returned insufficient data ({len(api_restaurants)} restaurants). Running scraper fallback...")
                scraped_rests = await ScraperService.scrape_restaurants(city, trip_id, db)
                
                existing_names = {r["name"].lower() for r in api_restaurants}
                for sr in scraped_rests:
                    if sr["name"].lower() not in existing_names:
                        api_restaurants.append(sr)
                        existing_names.add(sr["name"].lower())

            # Save to DB
            for r in api_restaurants:
                exists = db.query(Restaurant).filter(Restaurant.trip_id == trip_id, Restaurant.name == r["name"]).first()
                if not exists:
                    new_rest = Restaurant(
                        trip_id=trip_id,
                        name=r["name"],
                        lat=r["lat"],
                        lon=r["lon"],
                        address=r.get("address", ""),
                        distance=r.get("distance", 0),
                        cuisine=r.get("cuisine", ""),
                        rating=r.get("rating", 4.0),
                        source=r.get("source", "api")
                    )
                    db.add(new_rest)
            db.commit()

        # Enrich with images
        try:
            from backend.app.services.image_service import ImageService
            import asyncio
            tasks = [ImageService.get_image_for_query(db, r["name"], "restaurant") for r in api_restaurants]
            restaurant_images = await asyncio.gather(*tasks)
            for r, img in zip(api_restaurants, restaurant_images):
                r["image"] = img
        except Exception as e:
            print(f"[PlacesService.get_restaurants] Failed to fetch restaurant images: {e}")
            for r in api_restaurants:
                r["image"] = "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?q=80&w=800&auto=format&fit=crop"

        return api_restaurants

    @staticmethod
    async def get_attractions(db: Session, trip_id: str, city: str, lat: float, lon: float) -> Dict[str, List[Dict[str, Any]]]:
        """
        Gets tourist attractions grouped by category. Queries the local DB first.
        If empty or has less than 15 attractions, clears cache and fetches fresh from both OpenTripMap and Geoapify,
        merges results, removes duplicates, and saves to DB.
        """
        db_places = db.query(TouristPlace).filter(TouristPlace.trip_id == trip_id).all()
        categories = ["Beaches", "Temples", "Museums", "Parks", "Waterfalls", "Historical Places", "Adventure", "Shopping", "Lakes"]
        
        if len(db_places) < 15:
            if db_places:
                print(f"[PlacesService] Low cached attractions count ({len(db_places)}). Rebuilding cache...")
                db.query(TouristPlace).filter(TouristPlace.trip_id == trip_id).delete()
                db.commit()
            db_places = []

        if db_places:
            print(f"[PlacesService] DB Hit for attractions: {len(db_places)} found.")
            results = {cat: [] for cat in categories}
            for p in db_places:
                if p.category in results:
                    results[p.category].append({
                        "name": p.name,
                        "xid": p.xid,
                        "category": p.category,
                        "lat": p.lat,
                        "lon": p.lon,
                        "distance": p.distance,
                        "image": p.image,
                        "description": p.description,
                        "rating": p.rating,
                        "wikipedia": p.wikipedia,
                        "source": p.source
                    })
            return results

        print(f"[PlacesService] DB Miss or low cache. Fetching attractions from both APIs for: {city}")
        results = {cat: [] for cat in categories}
        all_attractions_list = []

        GEOAPIFY_CATEGORIES_MAPPING = {
            "Beaches": "beach",
            "Temples": "religion.place_of_worship",
            "Museums": "entertainment.museum,tourism.attraction",
            "Parks": "leisure.park",
            "Waterfalls": "natural",
            "Historical Places": "tourism.sights,building.historic",
            "Adventure": "entertainment.theme_park,leisure.playground",
            "Shopping": "commercial.shopping_mall,activity.marketplace",
            "Lakes": "natural"
        }

        # Concurrently fetch all categories to maximize speed
        import asyncio
        tasks = []
        for category in categories:
            # OpenTripMap Task
            otm_task = OpenTripMapService.get_places_by_radius(lat, lon, category, limit=100, radius=50000)
            
            # Geoapify Task
            geo_cat = GEOAPIFY_CATEGORIES_MAPPING.get(category, "tourism.sights")
            geo_task = GeoapifyService.get_places(lat, lon, geo_cat, limit=50, radius=50000)
            
            tasks.append((category, otm_task, geo_task))

        # Run all requests in parallel
        futures = [asyncio.gather(t[1], t[2]) for t in tasks]
        responses = await asyncio.gather(*futures)

        total_geoapify_count = 0
        total_opentripmap_count = 0
        total_merged_count = 0

        for (category, _, _), (otm_places, geo_places) in zip(tasks, responses):
            raw_otm = len(otm_places)
            raw_geo = len(geo_places)
            total_opentripmap_count += raw_otm
            total_geoapify_count += raw_geo

            category_merged = []
            
            # 1. Add OpenTripMap places
            for p in otm_places:
                category_merged.append(p)
            
            # 2. Add Geoapify places mapped to the same structure
            for gp in geo_places:
                category_merged.append({
                    "name": gp["name"],
                    "xid": gp.get("place_id") or f"geo-{gp['name']}",
                    "category": category,
                    "lat": gp["lat"],
                    "lon": gp["lon"],
                    "distance": gp.get("distance", 0),
                    "image": None,
                    "description": "No description available.",
                    "rating": 4.0,
                    "wikipedia": "",
                    "source": "api"
                })

            total_merged_count += len(category_merged)

            # 3. Remove duplicates within this category using normalized name + coordinates
            category_unique = []
            for p in category_merged:
                name_norm = "".join(c for c in p["name"].lower() if c.isalnum())
                if not name_norm or name_norm in ["unknownname", "unknownattraction"]:
                    continue
                
                is_dup = False
                for up in category_unique:
                    up_name_norm = "".join(c for c in up["name"].lower() if c.isalnum())
                    
                    # Exact name match
                    if name_norm == up_name_norm:
                        is_dup = True
                        break
                    
                    # Proximity match: within ~100m (0.001 degrees) with substring overlap
                    lat_diff = abs(up["lat"] - p["lat"])
                    lon_diff = abs(up["lon"] - p["lon"])
                    if lat_diff < 0.001 and lon_diff < 0.001:
                        if name_norm in up_name_norm or up_name_norm in name_norm:
                            is_dup = True
                            break
                
                if not is_dup:
                    category_unique.append(p)

            results[category] = category_unique
            all_attractions_list.extend(category_unique)

        final_count = len(all_attractions_list)

        # Log backend counts as required by task 9
        print(f"[PlacesService] Attractions Count Debug:")
        print(f"  - Geoapify count: {total_geoapify_count}")
        print(f"  - OpenTripMap count: {total_opentripmap_count}")
        print(f"  - Merged count (before de-duplication): {total_merged_count}")
        print(f"  - Final count returned to frontend (after de-duplication): {final_count}")

        # If total returned attractions are insufficient (< 3), trigger scraper fallback
        if final_count < 3:
            print(f"[PlacesService] Merged API returned insufficient attractions ({final_count}). Running scraper fallback...")
            scraped_attractions = await ScraperService.scrape_attractions(city, trip_id, db)
            
            existing_names = {a["name"].lower() for a in all_attractions_list}
            for sa in scraped_attractions:
                if sa["name"].lower() not in existing_names:
                    cat = sa["category"]
                    if cat in results:
                        results[cat].append(sa)
                    all_attractions_list.append(sa)
                    existing_names.add(sa["name"].lower())

        # Save to DB
        for p in all_attractions_list:
            exists = db.query(TouristPlace).filter(TouristPlace.trip_id == trip_id, TouristPlace.name == p["name"]).first()
            if not exists:
                new_place = TouristPlace(
                    trip_id=trip_id,
                    name=p["name"],
                    xid=p.get("xid", ""),
                    category=p.get("category", "Other"),
                    lat=p.get("lat", 0.0),
                    lon=p.get("lon", 0.0),
                    distance=p.get("distance", 0.0),
                    image=p.get("image", ""),
                    description=p.get("description", ""),
                    rating=p.get("rating", 4.0),
                    wikipedia=p.get("wikipedia", ""),
                    source=p.get("source", "api")
                )
                db.add(new_place)
        db.commit()

        # Enrich missing images lazily and save to DB
        try:
            from backend.app.services.image_service import ImageService
            
            missing_img_attractions = [a for a in all_attractions_list if not a.get("image")]
            
            if missing_img_attractions:
                print(f"[PlacesService.get_attractions] Enriching {len(missing_img_attractions)} attractions with dynamic Pexels/Pixabay images...")
                img_tasks = [ImageService.get_image_for_query(db, a["name"], "attraction") for a in missing_img_attractions]
                resolved_images = await asyncio.gather(*img_tasks)
                
                # Update both the response dict and the database
                for attr, img_url in zip(missing_img_attractions, resolved_images):
                    attr["image"] = img_url
                    # Also update database row lazily
                    db_place = db.query(TouristPlace).filter(
                        TouristPlace.trip_id == trip_id,
                        TouristPlace.name == attr["name"]
                    ).first()
                    if db_place:
                        db_place.image = img_url
                db.commit()
        except Exception as img_err:
            print(f"[PlacesService.get_attractions] Lazy image loading failed: {img_err}")

        return results

    @staticmethod
    async def get_nearby_services(db: Session, trip_id: str, lat: float, lon: float) -> Dict[str, Any]:
        """
        Wraps Geoapify utility and emergency services queries.
        """
        hospitals = await GeoapifyService.get_places(lat, lon, "healthcare.hospital", limit=50)
        atms = await GeoapifyService.get_places(lat, lon, "service.financial.atm", limit=50)
        petrol = await GeoapifyService.get_places(lat, lon, "service.vehicle.fuel", limit=50)
        return {
            "hospitals": hospitals,
            "atms": atms,
            "petrol_pumps": petrol
        }

    @staticmethod
    async def get_route(db: Session, trip_id: str, source_lat: float, source_lon: float, dest_lat: float, dest_lon: float) -> Optional[Dict[str, Any]]:
        """
        Wraps Geoapify routing services.
        """
        return await GeoapifyService.get_route(source_lat, source_lon, dest_lat, dest_lon)
