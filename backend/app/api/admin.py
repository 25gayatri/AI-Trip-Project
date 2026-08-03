from fastapi import APIRouter
from backend.app.services.ai_orchestrator import ai_orchestrator

router = APIRouter(prefix="/api/admin", tags=["Admin Tools"])

@router.get("/ai-status")
async def get_ai_status():
    """
    Exposes metrics, telemetry, and details about the multi-provider AI architecture.
    """
    return {
        "active_provider": ai_orchestrator.active_provider,
        "response_time": {
            "last_ms": round(ai_orchestrator.last_response_time * 1000.0, 2),
            "moving_avg_ms": round(ai_orchestrator.response_time_moving_avg * 1000.0, 2)
        },
        "token_usage": {
            "total": ai_orchestrator.total_token_usage
        },
        "errors": {
            "count": ai_orchestrator.error_count,
            "log": ai_orchestrator.errors
        },
        "current_fallback_provider": ai_orchestrator.current_fallback
    }
