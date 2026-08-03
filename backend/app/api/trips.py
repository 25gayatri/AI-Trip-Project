import json
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from sqlalchemy.orm import Session
from backend.app.database.connection import get_db
from backend.app.models.models import Trip, Member, DestinationCache, User
from backend.app.schemas.schemas import TripCreate, TripResponse, TripDetailResponse, MemberResponse
from backend.app.auth.jwt import get_current_user
from backend.app.services.ai_service import AIService
from backend.app.services.places import PlacesService
from backend.app.services.weather import WeatherService
from backend.app.services.geoapify import GeoapifyService
from backend.app.services.scraper import ScraperService

router = APIRouter(prefix="/api/trips", tags=["Trips"])

@router.post("", response_model=TripResponse, status_code=status.HTTP_201_CREATED)
async def create_trip(trip_in: TripCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Create a new trip. Automatically geocodes the destination city, creates the trip,
    and seeds members (including the creator).
    """
    # 1. Geocode Destination
    lat, lon = None, None
    coords = await GeoapifyService.geocode(trip_in.destination)
    if coords:
        lat = coords["lat"]
        lon = coords["lon"]
    else:
        # Fallback to general search or set None
        pass

    # 2. Create Trip
    new_trip = Trip(
        name=trip_in.name,
        source=trip_in.source,
        destination=trip_in.destination,
        destination_lat=lat,
        destination_lon=lon,
        start_date=trip_in.start_date,
        end_date=trip_in.end_date,
        budget=trip_in.budget,
        currency=trip_in.currency,
        number_of_travelers=trip_in.number_of_travelers,
        description=trip_in.description,
        created_by=current_user.id
    )
    db.add(new_trip)
    db.commit()
    db.refresh(new_trip)

    # 2.5 Pre-fetch and cache destination cover image and gallery
    try:
        from backend.app.services.image_service import ImageService
        from backend.app.models.models import DestinationCache
        img_res = await ImageService.get_destination_images_cached(db, new_trip.destination)
        hero_url = img_res.get("heroImage")
        if hero_url:
            new_cache = DestinationCache(
                trip_id=new_trip.id,
                cache_type="cover_image",
                data={"url": hero_url, "gallery": img_res.get("gallery", [])}
            )
            db.add(new_cache)
            db.commit()
    except Exception as img_err:
        print(f"[create_trip] Failed to pre-fetch cover image: {img_err}")


    # 3. Create members
    # Add creator as a member (owner)
    creator_member = Member(
        trip_id=new_trip.id, 
        name=current_user.full_name, 
        email=current_user.email,
        user_id=current_user.id,
        is_registered=True,
        role="owner",
        status="joined"
    )
    db.add(creator_member)
    
    # Add additional friends
    for member_name in trip_in.members:
        name_stripped = member_name.strip()
        if name_stripped and name_stripped != current_user.full_name:
            friend_member = Member(
                trip_id=new_trip.id, 
                name=name_stripped,
                role="guest",
                status="joined",
                is_registered=False
            )
            db.add(friend_member)
            
    db.commit()
    return new_trip

@router.get("", response_model=List[TripResponse])
def list_trips(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    List all trips created by or featuring the current user.
    """
    # Fetch trips where user is the creator OR is a member (registered & joined)
    trips = db.query(Trip).join(Member, Member.trip_id == Trip.id, isouter=True).filter(
        (Trip.created_by == current_user.id) | (Member.user_id == current_user.id)
    ).distinct().order_by(Trip.start_date.asc()).all()
    return trips

@router.get("/{trip_id}", response_model=TripDetailResponse)
def get_trip_details(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Fetch full trip details, including all members.
    """
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
        
    members = db.query(Member).filter(Member.trip_id == trip_id).all()
    return {
        "trip": trip,
        "members": members
    }

@router.delete("/{trip_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trip(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Delete a trip.
    """
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    
    if trip.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this trip")
        
    db.delete(trip)
    db.commit()
    return None

# CACHING WRAPPER ENDPOINTS FOR THIRD-PARTY APIs
async def get_cached_or_fetch(db: Session, trip_id: str, cache_type: str, fetch_func) -> dict:
    # Check cache
    cache = db.query(DestinationCache).filter(
        DestinationCache.trip_id == trip_id, 
        DestinationCache.cache_type == cache_type
    ).first()
    
    if cache:
        return cache.data
        
    # Fetch from API
    fetched_data = await fetch_func()
    
    # Save cache
    new_cache = DestinationCache(
        trip_id=trip_id,
        cache_type=cache_type,
        data=fetched_data
    )
    db.add(new_cache)
    db.commit()
    return fetched_data

@router.get("/{trip_id}/hotels")
async def get_trip_hotels(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if not trip.destination_lat or not trip.destination_lon:
        raise HTTPException(status_code=400, detail="Trip destination has not been geocoded")
    return await PlacesService.get_hotels(db, trip.id, trip.destination, trip.destination_lat, trip.destination_lon)

@router.get("/{trip_id}/restaurants")
async def get_trip_restaurants(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if not trip.destination_lat or not trip.destination_lon:
        raise HTTPException(status_code=400, detail="Trip destination has not been geocoded")
    return await PlacesService.get_restaurants(db, trip.id, trip.destination, trip.destination_lat, trip.destination_lon)

@router.get("/{trip_id}/nearby-services")
async def get_trip_services(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if not trip.destination_lat or not trip.destination_lon:
        raise HTTPException(status_code=400, detail="Trip destination has not been geocoded")
    return await PlacesService.get_nearby_services(db, trip.id, trip.destination_lat, trip.destination_lon)

@router.get("/{trip_id}/route")
async def get_trip_route(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    source_coords = await GeoapifyService.geocode(trip.source)
    if not source_coords or not trip.destination_lat or not trip.destination_lon:
        return {"error": "Could not calculate routing coordinates."}
    route_data = await PlacesService.get_route(
        db, trip.id,
        source_coords["lat"], source_coords["lon"],
        trip.destination_lat, trip.destination_lon
    )
    return route_data or {"error": "Routing API returned empty results."}

@router.get("/{trip_id}/attractions")
async def get_trip_attractions(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if not trip.destination_lat or not trip.destination_lon:
        raise HTTPException(status_code=400, detail="Trip destination has not been geocoded")
    return await PlacesService.get_attractions(db, trip.id, trip.destination, trip.destination_lat, trip.destination_lon)

@router.get("/{trip_id}/weather")
async def get_trip_weather(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if not trip.destination_lat or not trip.destination_lon:
        print(f"[get_trip_weather] Coordinates missing for trip {trip_id}. Returning None.")
        return None
    return await WeatherService.get_weather(db, trip.id, trip.destination, trip.destination_lat, trip.destination_lon)

@router.get("/{trip_id}/cover-image")
async def get_trip_cover_image(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    print(f"[CoverImage API] incoming request: GET /api/trips/{trip_id}/cover-image | UserID={current_user.id}")
    
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
        
    destination = trip.destination
    lat = trip.destination_lat
    lon = trip.destination_lon
    user_id = current_user.id
    default_img = "https://images.unsplash.com/photo-1506744038136-46273834b3fb"
    fallback_response = {
        "success": True, 
        "url": default_img, 
        "image_url": default_img,
        "gallery": [], 
        "destination": destination,
        "photographer": "Default",
        "source": "default",
        "query_used": "Default Fallback"
    }

    from backend.app.services.image_service import ImageService
    from backend.app.models.models import ScrapedData
    clean_query = destination.strip().lower()

    # Check cache status to print hit/miss logs with Trip details
    cache_exists = db.query(ScrapedData).filter(
        ScrapedData.query == clean_query,
        ScrapedData.category == "images"
    ).first()

    from datetime import datetime, timedelta
    now = datetime.utcnow()
    thirty_days_ago = now - timedelta(days=30)
    cache_hit = cache_exists and cache_exists.created_at >= thirty_days_ago
    
    print(f"[CoverImage Request] Trip ID: {trip_id} | Destination: {destination} | Lat: {lat} | Lon: {lon} | User ID: {user_id} | Cache status: {'HIT' if cache_hit else 'MISS'}")

    try:
        image_data = await ImageService.get_destination_images_cached(db, destination)
        
        # Format the response for frontend compatibility
        hero_image = image_data.get("url") or image_data.get("heroImage") or default_img
        
        response_data = {
            "success": True,
            "url": hero_image,
            "image_url": hero_image,
            "photographer": image_data.get("photographer", "Pixabay/Pexels"),
            "source": image_data.get("source", "api"),
            "query_used": image_data.get("query_used", destination),
            "destination": destination,
            "gallery": image_data.get("gallery", [])
        }
        return response_data
    except Exception as err:
        print(f"[CoverImage API] ImageService failed for destination '{destination}': {err}")
        return fallback_response

@router.get("/{trip_id}/itinerary")
async def get_trip_itinerary(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
        
    hotels_cache = db.query(DestinationCache).filter(DestinationCache.trip_id == trip.id, DestinationCache.cache_type == "hotels").first()
    attractions_cache = db.query(DestinationCache).filter(DestinationCache.trip_id == trip.id, DestinationCache.cache_type == "attractions").first()
    
    hotels = hotels_cache.data if hotels_cache else []
    attractions_list = []
    if attractions_cache:
        for cat, places in attractions_cache.data.items():
            attractions_list.extend(places)
            
    details = {
        "name": trip.name,
        "source": trip.source,
        "destination": trip.destination,
        "start_date": trip.start_date,
        "end_date": trip.end_date,
        "budget": trip.budget,
        "currency": trip.currency,
        "number_of_travelers": trip.number_of_travelers,
        "description": trip.description
    }
    
    return await AIService.generate_itinerary(
        trip_details=details,
        attractions=attractions_list,
        hotels=hotels,
        weather_forecast=None,
        trip_id=trip.id,
        user_id=str(current_user.id),
        db=db,
        force_fresh=False
    )

@router.post("/{trip_id}/itinerary/regenerate")
async def regenerate_trip_itinerary(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
        
    hotels_cache = db.query(DestinationCache).filter(DestinationCache.trip_id == trip.id, DestinationCache.cache_type == "hotels").first()
    attractions_cache = db.query(DestinationCache).filter(DestinationCache.trip_id == trip.id, DestinationCache.cache_type == "attractions").first()
    
    hotels = hotels_cache.data if hotels_cache else []
    attractions_list = []
    if attractions_cache:
        for cat, places in attractions_cache.data.items():
            attractions_list.extend(places)
            
    details = {
        "name": trip.name,
        "source": trip.source,
        "destination": trip.destination,
        "start_date": trip.start_date,
        "end_date": trip.end_date,
        "budget": trip.budget,
        "currency": trip.currency,
        "number_of_travelers": trip.number_of_travelers,
        "description": trip.description
    }
    
    return await AIService.generate_itinerary(
        trip_details=details,
        attractions=attractions_list,
        hotels=hotels,
        weather_forecast=None,
        trip_id=trip.id,
        user_id=str(current_user.id),
        db=db,
        force_fresh=True
    )

class MemberCreateRequest(BaseModel):
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None

@router.post("/{trip_id}/members", response_model=MemberResponse)
def add_trip_member(
    trip_id: str,
    req: MemberCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if trip.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Only the trip owner can add members")
        
    existing = db.query(Member).filter(Member.trip_id == trip_id, Member.name == req.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Member with this name already exists in the trip")
        
    user_id = None
    is_registered = False
    status = "joined"
    role = "guest"
    
    if req.email:
        user = db.query(User).filter(User.email == req.email).first()
        if user:
            user_id = user.id
            is_registered = True
            role = "member"
        else:
            role = "member"
            status = "pending"
            
    new_member = Member(
        trip_id=trip_id,
        name=req.name,
        email=req.email,
        phone=req.phone,
        user_id=user_id,
        is_registered=is_registered,
        role=role,
        status=status,
        joined_at=datetime.utcnow()
    )
    db.add(new_member)
    db.commit()
    db.refresh(new_member)
    return new_member

@router.delete("/{trip_id}/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_trip_member(
    trip_id: str,
    member_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if trip.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Only the trip owner can remove members")
        
    member = db.query(Member).filter(Member.id == member_id, Member.trip_id == trip_id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
    if member.role == "owner":
        raise HTTPException(status_code=400, detail="Cannot remove the trip owner")
        
    db.delete(member)
    db.commit()
    return None

@router.post("/{trip_id}/members/{member_id}/approve", response_model=MemberResponse)
def approve_join_request(
    trip_id: str,
    member_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if trip.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Only the trip owner can approve join requests")
        
    member = db.query(Member).filter(Member.id == member_id, Member.trip_id == trip_id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
        
    member.status = "joined"
    if member.email:
        user = db.query(User).filter(User.email == member.email).first()
        if user:
            member.user_id = user.id
            member.is_registered = True
            
    db.commit()
    db.refresh(member)
    return member

@router.post("/{trip_id}/join", response_model=MemberResponse)
def join_trip(
    trip_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
        
    existing = db.query(Member).filter(Member.trip_id == trip_id, Member.user_id == current_user.id).first()
    if existing:
        return existing
        
    pending = db.query(Member).filter(Member.trip_id == trip_id, Member.email == current_user.email).first()
    if pending:
        pending.user_id = current_user.id
        pending.is_registered = True
        pending.status = "joined"
        db.commit()
        db.refresh(pending)
        return pending
        
    new_member = Member(
        trip_id=trip_id,
        name=current_user.full_name,
        email=current_user.email,
        user_id=current_user.id,
        is_registered=True,
        role="member",
        status="pending",
        joined_at=datetime.utcnow()
    )
    db.add(new_member)
    db.commit()
    db.refresh(new_member)
    return new_member
