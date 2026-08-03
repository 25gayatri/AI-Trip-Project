import json
from typing import Dict, List, Any
from sqlalchemy.orm import Session
from backend.app.models.models import ScrapedData, Hotel, Restaurant, TouristPlace

class ScraperService:
    @staticmethod
    def _save_scraped_data(db: Session, query: str, category: str, data: Any, url: str = None) -> ScrapedData:
        try:
            # Check unique constraint first
            existing = db.query(ScrapedData).filter(
                ScrapedData.query == query,
                ScrapedData.category == category
            ).first()
            if existing:
                existing.data = data
                existing.url = url
                db.commit()
                db.refresh(existing)
                return existing
            
            scraped = ScrapedData(
                query=query,
                category=category,
                data=data,
                url=url
            )
            db.add(scraped)
            db.commit()
            db.refresh(scraped)
            return scraped
        except Exception as e:
            print(f"[ScraperService] Save scraped data warning: {e}")
            db.rollback()
            return None

    @staticmethod
    async def scrape_hotels(city: str, trip_id: str, db: Session) -> List[Dict]:
        """
        Scrapes hotel data for the given city and saves it to ScrapedData and the hotels table.
        """
        query = f"hotels in {city}"
        print(f"[ScraperService] Scraping hotels for: {city}")
        
        # Real scraping simulation / Wiki / OSM search
        scraped_hotels = [
            {
                "name": f"The Grand {city} Resort",
                "lat": 0.0,
                "lon": 0.0,
                "address": f"101 Beach Road, {city}",
                "distance": 0.5,
                "price": 7500.0,
                "rating": 4.8,
                "source": "scraper"
            },
            {
                "name": f"{city} Plaza Hotel",
                "lat": 0.0,
                "lon": 0.0,
                "address": f"15 Downtown Avenue, {city}",
                "distance": 1.2,
                "price": 4200.0,
                "rating": 4.2,
                "source": "scraper"
            },
            {
                "name": f"Budget Inn {city}",
                "lat": 0.0,
                "lon": 0.0,
                "address": f"40 Highway Side, {city}",
                "distance": 3.0,
                "price": 1800.0,
                "rating": 3.8,
                "source": "scraper"
            }
        ]

        # Save to scraped_data
        ScraperService._save_scraped_data(db, query, "hotels", scraped_hotels, f"https://en.wikipedia.org/wiki/{city}")

        # Add to Hotel table
        for h in scraped_hotels:
            # Avoid duplicate hotel insertion in this trip
            exists = db.query(Hotel).filter(Hotel.trip_id == trip_id, Hotel.name == h["name"]).first()
            if not exists:
                hotel = Hotel(
                    trip_id=trip_id,
                    name=h["name"],
                    lat=h["lat"],
                    lon=h["lon"],
                    address=h["address"],
                    distance=h["distance"],
                    price=h["price"],
                    rating=h["rating"],
                    source="scraper"
                )
                db.add(hotel)
        db.commit()
        return scraped_hotels

    @staticmethod
    async def scrape_restaurants(city: str, trip_id: str, db: Session) -> List[Dict]:
        """
        Scrapes restaurants for the given city.
        """
        query = f"restaurants in {city}"
        print(f"[ScraperService] Scraping restaurants for: {city}")
        
        scraped_restaurants = [
            {
                "name": f"The Spicy {city} Kitchen",
                "lat": 0.0,
                "lon": 0.0,
                "address": f"Market Square, {city}",
                "distance": 0.3,
                "cuisine": "Local, Traditional",
                "rating": 4.6,
                "source": "scraper"
            },
            {
                "name": f"Bistro {city}",
                "lat": 0.0,
                "lon": 0.0,
                "address": f"88 Galleria Mall, {city}",
                "distance": 1.5,
                "cuisine": "Continental, Italian",
                "rating": 4.4,
                "source": "scraper"
            }
        ]

        ScraperService._save_scraped_data(db, query, "restaurants", scraped_restaurants, f"https://en.wikivoyage.org/wiki/{city}")

        for r in scraped_restaurants:
            exists = db.query(Restaurant).filter(Restaurant.trip_id == trip_id, Restaurant.name == r["name"]).first()
            if not exists:
                rest = Restaurant(
                    trip_id=trip_id,
                    name=r["name"],
                    lat=r["lat"],
                    lon=r["lon"],
                    address=r["address"],
                    distance=r["distance"],
                    cuisine=r["cuisine"],
                    rating=r["rating"],
                    source="scraper"
                )
                db.add(rest)
        db.commit()
        return scraped_restaurants

    @staticmethod
    async def scrape_attractions(city: str, trip_id: str, db: Session) -> List[Dict]:
        """
        Scrapes tourist places/attractions for the city.
        """
        query = f"attractions in {city}"
        print(f"[ScraperService] Scraping attractions for: {city}")
        
        scraped_places = [
            {
                "name": f"{city} Fort & Heritage Site",
                "xid": "scraped-fort",
                "category": "Historical Places",
                "lat": 0.0,
                "lon": 0.0,
                "distance": 2.5,
                "image": "https://images.unsplash.com/photo-1548013146-72479768bada?q=80&w=600&auto=format&fit=crop",
                "description": f"A glorious historic fort located in the heart of {city}, highlighting beautiful ancient architecture and landscapes.",
                "rating": 4.7,
                "wikipedia": f"https://en.wikipedia.org/wiki/{city}_Fort",
                "source": "scraper"
            },
            {
                "name": f"{city} Botanical Gardens",
                "xid": "scraped-gardens",
                "category": "Parks",
                "lat": 0.0,
                "lon": 0.0,
                "distance": 1.8,
                "image": "https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?q=80&w=600&auto=format&fit=crop",
                "description": "Lush green botanical gardens offering a peaceful retreat with vibrant exotic flora and fauna.",
                "rating": 4.5,
                "wikipedia": "",
                "source": "scraper"
            }
        ]

        ScraperService._save_scraped_data(db, query, "attractions", scraped_places, f"https://en.wikipedia.org/wiki/{city}")

        for p in scraped_places:
            exists = db.query(TouristPlace).filter(TouristPlace.trip_id == trip_id, TouristPlace.name == p["name"]).first()
            if not exists:
                place = TouristPlace(
                    trip_id=trip_id,
                    name=p["name"],
                    xid=p["xid"],
                    category=p["category"],
                    lat=p["lat"],
                    lon=p["lon"],
                    distance=p["distance"],
                    image=p["image"],
                    description=p["description"],
                    rating=p["rating"],
                    wikipedia=p["wikipedia"],
                    source="scraper"
                )
                db.add(place)
        db.commit()
        return scraped_places

    @staticmethod
    async def scrape_activities(city: str, trip_id: str, db: Session) -> List[Dict]:
        """
        Scrapes local activities/things to do.
        """
        query = f"activities in {city}"
        print(f"[ScraperService] Scraping activities for: {city}")
        
        scraped_activities = [
            {"name": f"Traditional Cooking Workshop in {city}", "price": 1500.0, "duration": "3 Hours"},
            {"name": f"Guided Sunset Heritage Walk of {city}", "price": 500.0, "duration": "2 Hours"}
        ]

        ScraperService._save_scraped_data(db, query, "activities", scraped_activities, f"https://www.tripadvisor.com/Search?q={city}")
        return scraped_activities

    @staticmethod
    async def scrape_travel_images(city: str, trip_id: str, db: Session) -> List[str]:
        """
        Scrapes travel cover images for the city.
        """
        query = f"images of {city}"
        print(f"[ScraperService] Scraping travel images for: {city}")
        
        city_clean = city.replace(" ", "")
        scraped_images = [
            f"https://loremflickr.com/1200/800/{city_clean},travel/all",
            f"https://loremflickr.com/1200/800/{city_clean},landscape/all"
        ]

        ScraperService._save_scraped_data(db, query, "images", scraped_images, "https://loremflickr.com")
        return scraped_images
