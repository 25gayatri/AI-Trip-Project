import uuid
from datetime import datetime
from sqlalchemy import Column, String, Float, Integer, Date, DateTime, ForeignKey, Text, JSON, UniqueConstraint, Boolean
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()

class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    trips = relationship("Trip", back_populates="creator", cascade="all, delete-orphan")

class Trip(Base):
    __tablename__ = "trips"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(255), nullable=False)
    source = Column(String(255), nullable=False)
    destination = Column(String(255), nullable=False)
    destination_lat = Column(Float, nullable=True)
    destination_lon = Column(Float, nullable=True)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)
    budget = Column(Float, nullable=False)
    currency = Column(String(10), default="INR")
    number_of_travelers = Column(Integer, default=1)
    description = Column(Text, nullable=True)
    created_by = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    creator = relationship("User", back_populates="trips")
    members = relationship("Member", back_populates="trip", cascade="all, delete-orphan")
    expenses = relationship("Expense", back_populates="trip", cascade="all, delete-orphan")
    caches = relationship("DestinationCache", back_populates="trip", cascade="all, delete-orphan")

class Member(Base):
    __tablename__ = "members"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    email = Column(String(255), nullable=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    phone = Column(String(50), nullable=True)
    is_registered = Column(Boolean, default=False, nullable=False)
    role = Column(String(50), default="guest", nullable=False)  # 'owner', 'member', 'guest'
    status = Column(String(50), default="joined", nullable=False) # 'joined', 'pending'
    joined_at = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)

    trip = relationship("Trip", back_populates="members")
    pays = relationship("ExpensePayer", back_populates="member", cascade="all, delete-orphan")
    owes = relationship("ExpenseShare", back_populates="member", cascade="all, delete-orphan")

    __table_args__ = (
        UniqueConstraint("trip_id", "name", name="uq_trip_member_name"),
    )

class Expense(Base):
    __tablename__ = "expenses"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    category = Column(String(50), nullable=False)  # e.g., Hotel, Food, Taxi, Shopping, etc.
    amount = Column(Float, nullable=False)
    date = Column(Date, nullable=False)
    notes = Column(Text, nullable=True)
    receipt_image = Column(Text, nullable=True)
    created_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    trip = relationship("Trip", back_populates="expenses")
    payers = relationship("ExpensePayer", back_populates="expense", cascade="all, delete-orphan")
    shares = relationship("ExpenseShare", back_populates="expense", cascade="all, delete-orphan")

class ExpensePayer(Base):
    __tablename__ = "expense_payers"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    expense_id = Column(String(36), ForeignKey("expenses.id", ondelete="CASCADE"), nullable=False)
    member_id = Column(String(36), ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    amount = Column(Float, nullable=False)

    expense = relationship("Expense", back_populates="payers")
    member = relationship("Member", back_populates="pays")

    @property
    def member_name(self) -> str:
        return self.member.name if self.member else ""

class ExpenseShare(Base):
    __tablename__ = "expense_shares"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    expense_id = Column(String(36), ForeignKey("expenses.id", ondelete="CASCADE"), nullable=False)
    member_id = Column(String(36), ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    amount = Column(Float, nullable=False)

    expense = relationship("Expense", back_populates="shares")
    member = relationship("Member", back_populates="owes")

    @property
    def member_name(self) -> str:
        return self.member.name if self.member else ""

class DestinationCache(Base):
    __tablename__ = "destination_caches"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    cache_type = Column(String(50), nullable=False)  # e.g. "hotels", "attractions", "weather", "itinerary"
    data = Column(JSON, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    trip = relationship("Trip", back_populates="caches")

    __table_args__ = (
        UniqueConstraint("trip_id", "cache_type", name="uq_trip_cache_type"),
    )

class Hotel(Base):
    __tablename__ = "hotels"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    address = Column(String(500), nullable=True)
    distance = Column(Float, nullable=True)
    price = Column(Float, nullable=True)
    rating = Column(Float, nullable=True)
    source = Column(String(50), default="api")  # "api", "scraper"
    created_at = Column(DateTime, default=datetime.utcnow)

class Restaurant(Base):
    __tablename__ = "restaurants"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    address = Column(String(500), nullable=True)
    distance = Column(Float, nullable=True)
    cuisine = Column(String(100), nullable=True)
    rating = Column(Float, nullable=True)
    source = Column(String(50), default="api")  # "api", "scraper"
    created_at = Column(DateTime, default=datetime.utcnow)

class TouristPlace(Base):
    __tablename__ = "tourist_places"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    xid = Column(String(100), nullable=True)
    category = Column(String(100), nullable=True)
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    distance = Column(Float, nullable=True)
    image = Column(String(1000), nullable=True)
    description = Column(Text, nullable=True)
    rating = Column(Float, nullable=True)
    wikipedia = Column(String(500), nullable=True)
    source = Column(String(50), default="api")  # "api", "scraper"
    created_at = Column(DateTime, default=datetime.utcnow)

class WeatherCache(Base):
    __tablename__ = "weather_caches"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    destination = Column(String(255), nullable=False)
    data = Column(JSON, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("trip_id", name="uq_weather_trip_id"),
    )

class VoiceLog(Base):
    __tablename__ = "voice_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    file_path = Column(String(500), nullable=False)
    transcript = Column(Text, nullable=True)
    ai_response = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class OCRReceipt(Base):
    __tablename__ = "ocr_receipts"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    file_path = Column(String(500), nullable=False)
    raw_text = Column(Text, nullable=True)
    parsed_data = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class ChatHistory(Base):
    __tablename__ = "chat_history"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(50), nullable=False)  # "user", "assistant"
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

class ScrapedData(Base):
    __tablename__ = "scraped_data"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    query = Column(String(255), nullable=False)
    category = Column(String(50), nullable=False)  # "hotels", "restaurants", "attractions", "activities", "images"
    data = Column(JSON, nullable=False)
    url = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("query", "category", name="uq_query_category"),
    )

class AIResponse(Base):
    __tablename__ = "ai_responses"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trip_id = Column(String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    prompt = Column(Text, nullable=False)
    response = Column(Text, nullable=False)
    model_used = Column(String(100), nullable=False)
    feature = Column(String(50), nullable=False)  # "itinerary", "chatbot", "ocr", "voice", "settlement"
    created_at = Column(DateTime, default=datetime.utcnow)
