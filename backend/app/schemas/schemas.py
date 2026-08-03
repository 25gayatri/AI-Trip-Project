from pydantic import BaseModel, EmailStr, Field
from datetime import date, datetime
from typing import List, Optional, Dict, Any

# User Schemas
class UserBase(BaseModel):
    email: EmailStr
    full_name: str

class UserCreate(UserBase):
    password: str = Field(..., min_length=6)

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserResponse(UserBase):
    id: str
    created_at: datetime

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse

class TokenData(BaseModel):
    email: Optional[str] = None

# Member Schemas
class MemberBase(BaseModel):
    name: str
    email: Optional[EmailStr] = None

class MemberCreate(MemberBase):
    pass

class MemberResponse(MemberBase):
    id: str
    trip_id: str
    user_id: Optional[str] = None
    phone: Optional[str] = None
    is_registered: bool = False
    role: str = "guest"
    status: str = "joined"
    joined_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True

# Trip Schemas
class TripBase(BaseModel):
    name: str
    source: str
    destination: str
    start_date: date
    end_date: date
    budget: float = Field(..., gt=0)
    currency: str = "INR"
    number_of_travelers: int = Field(1, ge=1)
    description: Optional[str] = None

class TripCreate(TripBase):
    members: List[str] = []  # List of names of friends to seed in trip

class TripResponse(TripBase):
    id: str
    created_by: str
    created_at: datetime
    destination_lat: Optional[float] = None
    destination_lon: Optional[float] = None

    class Config:
        from_attributes = True

class TripDetailResponse(BaseModel):
    trip: TripResponse
    members: List[MemberResponse]

    class Config:
        from_attributes = True

# Expense Schemas
class PayerInput(BaseModel):
    member_id: str
    amount: float = Field(..., gt=0)

class ShareInput(BaseModel):
    member_id: str
    amount: float = Field(..., gt=0)

class ExpenseCreate(BaseModel):
    title: str
    category: str
    amount: float = Field(..., gt=0)
    date: date
    notes: Optional[str] = None
    receipt_image: Optional[str] = None
    payers: List[PayerInput]
    shares: List[ShareInput]

class PayerResponse(BaseModel):
    member_id: str
    member_name: str
    amount: float

    class Config:
        from_attributes = True

class ShareResponse(BaseModel):
    member_id: str
    member_name: str
    amount: float

    class Config:
        from_attributes = True

class ExpenseResponse(BaseModel):
    id: str
    trip_id: str
    title: str
    category: str
    amount: float
    date: date
    notes: Optional[str] = None
    receipt_image: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime
    payers: List[PayerResponse]
    shares: List[ShareResponse]

    class Config:
        from_attributes = True

# Settlement Schemas
class SettlementTransaction(BaseModel):
    from_member_id: str
    from_member_name: str
    to_member_id: str
    to_member_name: str
    amount: float

class SettlementResponse(BaseModel):
    balances: Dict[str, float]  # Member Name -> Net Balance (positive is owed, negative is owes)
    transactions: List[SettlementTransaction]

# Budget Dashboard Schemas
class CategorySpend(BaseModel):
    category: str
    amount: float

class DailySpend(BaseModel):
    date: date
    amount: float

class BudgetDashboardResponse(BaseModel):
    budget: float
    total_spent: float
    remaining_budget: float
    category_spending: List[CategorySpend]
    daily_spending: List[DailySpend]

# AI Chat Schemas
class ChatMessage(BaseModel):
    role: str  # "user" or "model"
    content: str

class ChatRequest(BaseModel):
    message: str
    history: List[ChatMessage] = []

class ChatResponse(BaseModel):
    response: str

# Advanced Expense Management Schemas
class OCRItem(BaseModel):
    name: str
    amount: float

class OCRScanResponse(BaseModel):
    merchant_name: Optional[str] = None
    invoice_number: Optional[str] = None
    date: Optional[str] = None
    time: Optional[str] = None
    amount: Optional[float] = None
    currency: Optional[str] = None
    tax: Optional[float] = None
    items: List[OCRItem] = []
    payment_method: Optional[str] = None
    category: Optional[str] = None
    engine: Optional[str] = None
    payer_name: Optional[str] = None
    participants: Optional[List[str]] = None
    split_type: Optional[str] = None
    raw_ocr_text: Optional[str] = None
    gemini_raw_text: Optional[str] = None
    parsed_json: Optional[Dict[str, Any]] = None
    confidence_scores: Optional[Dict[str, float]] = None
    selection_reasons: Optional[Dict[str, str]] = None
    ocr_blocks: Optional[List[Dict[str, Any]]] = None
    uploaded_image_base64: Optional[str] = None
    enhanced_image_base64: Optional[str] = None
    is_suspicious: Optional[bool] = False
    suspicious_message: Optional[str] = None

class VoiceExpenseResponse(BaseModel):
    title: Optional[str] = None
    amount: Optional[float] = None
    category: Optional[str] = None
    payer_name: Optional[str] = None
    description: Optional[str] = None

class DuplicateCheckRequest(BaseModel):
    title: str
    amount: float
    date: date

class DuplicateCheckResponse(BaseModel):
    is_duplicate: bool
    message: Optional[str] = None

