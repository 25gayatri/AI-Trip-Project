from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from backend.app.database.connection import get_db
from backend.app.models.models import Trip, Expense, DestinationCache, ChatHistory
from backend.app.schemas.schemas import ChatRequest, ChatResponse
from backend.app.auth.jwt import get_current_user
from backend.app.models.models import User
from backend.app.services.ai_service import AIService

router = APIRouter(prefix="/api/trips/{trip_id}/chat", tags=["AI Chatbot"])

@router.post("", response_model=ChatResponse)
async def chat_with_trip_assistant(
    trip_id: str,
    chat_req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Chat with the AI travel assistant for the trip context.
    """
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    # 1. Fetch trip budget and spending context
    total_spent = db.query(func.sum(Expense.amount)).filter(Expense.trip_id == trip_id).scalar() or 0.0

    # 2. Get itinerary summary for assistant context
    itinerary_cache = db.query(DestinationCache).filter(
        DestinationCache.trip_id == trip_id,
        DestinationCache.cache_type == "itinerary"
    ).first()
    
    itinerary_summary = "Not generated yet."
    if itinerary_cache and isinstance(itinerary_cache.data, list):
        summary_list = []
        for day in itinerary_cache.data:
            day_num = day.get("day_number", 1)
            theme = day.get("theme", "Explore")
            summary_list.append(f"Day {day_num}: {theme}")
        itinerary_summary = ", ".join(summary_list)

    # Compile trip context
    trip_context = {
        "name": trip.name,
        "source": trip.source,
        "destination": trip.destination,
        "start_date": str(trip.start_date),
        "end_date": str(trip.end_date),
        "budget": trip.budget,
        "currency": trip.currency,
        "number_of_travelers": trip.number_of_travelers,
        "description": trip.description,
        "total_spent": total_spent,
        "itinerary_summary": itinerary_summary
    }

    # Format history schema for the service
    history_list = [{"role": msg.role, "content": msg.content} for msg in chat_req.history]

    # Save user message to chat history table
    user_chat = ChatHistory(
        trip_id=trip_id,
        user_id=current_user.id,
        role="user",
        content=chat_req.message
    )
    db.add(user_chat)
    db.commit()

    # Get response from Llama/Gemini
    ai_response = await AIService.chat_response(chat_req.message, history_list, trip_context, trip_id, str(current_user.id), db)
    
    # Save assistant response to chat history table
    assistant_chat = ChatHistory(
        trip_id=trip_id,
        user_id=current_user.id,
        role="assistant",
        content=ai_response
    )
    db.add(assistant_chat)
    db.commit()

    return {"response": ai_response}
