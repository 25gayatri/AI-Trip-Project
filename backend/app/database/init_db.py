from datetime import date, timedelta, datetime
from sqlalchemy.orm import Session
from backend.app.database.connection import SessionLocal, init_tables
from backend.app.models.models import User, Trip, Member, Expense, ExpensePayer, ExpenseShare, DestinationCache
from backend.app.auth.jwt import get_password_hash

def seed_db():
    init_tables()
    db: Session = SessionLocal()

    try:
        # 1. Create Test User
        test_email = "test@example.com"
        user = db.query(User).filter(User.email == test_email).first()
        if not user:
            user = User(
                email=test_email,
                password_hash=get_password_hash("password123"),
                full_name="Rahul Sharma"
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            print(f"Created test user: {user.email}")
        else:
            print("Test user already exists.")

        # 2. Create a Trip if none exists for this user
        trip = db.query(Trip).filter(Trip.created_by == user.id).first()
        if not trip:
            start_dt = date.today() + timedelta(days=10)
            end_dt = start_dt + timedelta(days=5)
            
            trip = Trip(
                name="Amazing Goa getaway",
                source="Delhi",
                destination="Goa",
                destination_lat=15.2993, # Goa Coordinates
                destination_lon=74.1240,
                start_date=start_dt,
                end_date=end_dt,
                budget=50000.0,
                currency="INR",
                number_of_travelers=4,
                description="Group beach trip with friends to relax and enjoy water sports.",
                created_by=user.id
            )
            db.add(trip)
            db.commit()
            db.refresh(trip)
            print(f"Created trip: {trip.name}")
        else:
            print("Trip already exists.")

        # 3. Create Trip Members
        members_list = ["Rahul Sharma", "Alice", "Bob", "Charlie"]
        members = {}
        for m_name in members_list:
            member = db.query(Member).filter(Member.trip_id == trip.id, Member.name == m_name).first()
            if not member:
                email = user.email if m_name == "Rahul Sharma" else None
                member = Member(trip_id=trip.id, name=m_name, email=email)
                db.add(member)
                db.commit()
                db.refresh(member)
                print(f"Added member {m_name}")
            members[m_name] = member

        # Clear existing expenses to avoid duplication if running seed multiple times
        db.query(ExpensePayer).filter(ExpensePayer.expense_id.in_(
            db.query(Expense.id).filter(Expense.trip_id == trip.id)
        )).delete(synchronize_session=False)
        
        db.query(ExpenseShare).filter(ExpenseShare.expense_id.in_(
            db.query(Expense.id).filter(Expense.trip_id == trip.id)
        )).delete(synchronize_session=False)
        
        db.query(Expense).filter(Expense.trip_id == trip.id).delete(synchronize_session=False)
        db.query(DestinationCache).filter(DestinationCache.trip_id == trip.id).delete(synchronize_session=False)
        db.commit()

        # 4. Seed Expense 1: Hotel Booking
        # Total: ₹16000. Paid By: Rahul (₹16000). Shared By: Rahul, Alice, Bob, Charlie (₹4000 each).
        exp1 = Expense(
            trip_id=trip.id,
            title="Hotel Stay - Beach Resort",
            category="Hotel",
            amount=16000.0,
            date=date.today(),
            notes="Booking for 4 nights"
        )
        db.add(exp1)
        db.commit()
        db.refresh(exp1)
        
        db.add(ExpensePayer(expense_id=exp1.id, member_id=members["Rahul Sharma"].id, amount=16000.0))
        for m_name in members_list:
            db.add(ExpenseShare(expense_id=exp1.id, member_id=members[m_name].id, amount=4000.0))

        # 5. Seed Expense 2: Seafood Dinner (Multi-payer & Partial participants)
        # Total: ₹6000. Paid By: Rahul (₹4000) and Alice (₹2000).
        # Shared By: Rahul, Alice, Bob (₹2000 each) - Charlie did not participate.
        exp2 = Expense(
            trip_id=trip.id,
            title="Seafood Dinner at Brittos",
            category="Food",
            amount=6000.0,
            date=date.today(),
            notes="Charlie skipped dinner to sleep early"
        )
        db.add(exp2)
        db.commit()
        db.refresh(exp2)
        
        db.add(ExpensePayer(expense_id=exp2.id, member_id=members["Rahul Sharma"].id, amount=4000.0))
        db.add(ExpensePayer(expense_id=exp2.id, member_id=members["Alice"].id, amount=2000.0))
        for m_name in ["Rahul Sharma", "Alice", "Bob"]:
            db.add(ExpenseShare(expense_id=exp2.id, member_id=members[m_name].id, amount=2000.0))

        # 6. Seed Expense 3: Taxi Ride
        # Total: ₹1500. Paid By: Bob (₹1500). Shared By: Alice, Charlie (₹750 each) - Rahul didn't join.
        exp3 = Expense(
            trip_id=trip.id,
            title="Scuba Taxi Transportation",
            category="Taxi",
            amount=1500.0,
            date=date.today() + timedelta(days=1),
            notes="Bob paid for Alice and Charlie's taxi ride"
        )
        db.add(exp3)
        db.commit()
        db.refresh(exp3)
        
        db.add(ExpensePayer(expense_id=exp3.id, member_id=members["Bob"].id, amount=1500.0))
        db.add(ExpenseShare(expense_id=exp3.id, member_id=members["Alice"].id, amount=750.0))
        db.add(ExpenseShare(expense_id=exp3.id, member_id=members["Charlie"].id, amount=750.0))

        db.commit()
        print("Expense seed data created successfully.")

        # Seed mock destination cache to avoid immediate external API hits during walkthrough
        hotels_mock = [
            {"name": "Goa Beach Resort", "address": "Calangute Beach Road", "distance": 120, "lat": 15.5494, "lon": 73.7535, "category": "accommodation.hotel"},
            {"name": "Seaview Cottages", "address": "Baga Beach Lane", "distance": 450, "lat": 15.5553, "lon": 73.7516, "category": "accommodation.hotel"}
        ]
        attractions_mock = {
            "Beaches": [{"name": "Calangute Beach", "description": "Popular sandy beach with water sports.", "rating": 5, "lat": 15.5442, "lon": 73.7551}],
            "Temples": [{"name": "Basilica of Bom Jesus", "description": "Historic UNESCO church containing relics of St. Francis Xavier.", "rating": 5, "lat": 15.5009, "lon": 73.9116}],
            "Museums": [], "Parks": [], "Waterfalls": [], "Historical Places": [], "Adventure": [], "Shopping": [], "Lakes": []
        }
        weather_mock = {
            "current": {"temp": 28.5, "feels_like": 31.0, "humidity": 78, "wind_speed": 4.5, "rain": 0, "description": "scattered clouds", "icon": "03d"},
            "forecast": [
                {"date": str(date.today()), "day": "Today", "short_date": "Today", "temp": 28.5, "humidity": 78, "wind_speed": 4.5, "rain_probability": 10.0, "description": "scattered clouds", "icon": "03d"}
            ]
        }
        itinerary_mock = [
            {
                "day_number": 1,
                "theme": "Arrival & Sunset Beach Walk",
                "activities": [
                    {"time": "12:00 PM", "title": "Check-in at Goa Beach Resort", "description": "Settle into your room and unpack.", "location": "Goa Beach Resort"},
                    {"time": "05:00 PM", "title": "Calangute Beach Walk", "description": "Relax and catch a beautiful sunset over the Arabian Sea.", "location": "Calangute Beach"},
                    {"time": "08:00 PM", "title": "Group Dinner", "description": "Seafood dinner with local music.", "location": "Brittos Bar & Restaurant"}
                ]
            }
        ]

        db.add(DestinationCache(trip_id=trip.id, cache_type="hotels", data=hotels_mock))
        db.add(DestinationCache(trip_id=trip.id, cache_type="attractions", data=attractions_mock))
        db.add(DestinationCache(trip_id=trip.id, cache_type="weather", data=weather_mock))
        db.add(DestinationCache(trip_id=trip.id, cache_type="itinerary", data=itinerary_mock))
        
        db.commit()
        print("Mock API caches seeded.")

    except Exception as e:
        db.rollback()
        print(f"Error seeding database: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    seed_db()
