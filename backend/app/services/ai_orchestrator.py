import time
import json
from datetime import datetime
from typing import List, Dict, Any, Optional
from backend.app.config import settings
from backend.app.services.ai_provider import OllamaProvider, GroqProvider, GeminiProvider

async def check_ollama_alive() -> bool:
    try:
        from backend.app.services.ollama import OllamaService
        await OllamaService.verify_ollama_availability()
        return True
    except Exception:
        return False

class AIOrchestrator:
    def __init__(self):
        self.ollama = OllamaProvider()
        self.groq = GroqProvider()
        self.gemini = GeminiProvider()
        
        # Telemetry metrics
        self.active_provider = "Ollama"
        self.current_fallback = "Groq"
        self.last_response_time = 0.0
        self.response_time_moving_avg = 0.0
        self.total_token_usage = 0
        self.error_count = 0
        self.errors = []

    async def _execute_with_fallback(self, method_name: str, *args, **kwargs) -> Any:
        ollama_alive = await check_ollama_alive()
        
        # Build priority queue
        provider_sequence = []
        if ollama_alive:
            provider_sequence.append(("Ollama", self.ollama))
        if settings.GROQ_API_KEY:
            provider_sequence.append(("Groq", self.groq))
        if settings.GEMINI_API_KEY:
            provider_sequence.append(("Gemini", self.gemini))

        if not provider_sequence:
            raise Exception("No AI providers configured or available.")

        last_error = None
        for i, (name, provider) in enumerate(provider_sequence):
            # Update metrics
            self.active_provider = name
            self.current_fallback = provider_sequence[i+1][0] if i + 1 < len(provider_sequence) else "None"
            
            # Try 2 times (initial + 1 retry)
            for attempt in range(2):
                start_time = time.time()
                try:
                    method = getattr(provider, method_name)
                    result, tokens = await method(*args, **kwargs)
                    
                    # Update success metrics
                    duration = time.time() - start_time
                    self.last_response_time = duration
                    self.response_time_moving_avg = (
                        (self.response_time_moving_avg * 0.9 + duration * 0.1)
                        if self.response_time_moving_avg > 0 else duration
                    )
                    self.total_token_usage += tokens
                    
                    print(f"[Orchestrator SUCCESS] Provider={name} | Method={method_name} | Attempt={attempt+1} | Time={duration:.2f}s | Tokens={tokens}")
                    return result
                except Exception as err:
                    # Update error metrics
                    self.error_count += 1
                    err_msg = str(err)
                    self.errors.append({
                        "provider": name,
                        "method": method_name,
                        "attempt": attempt + 1,
                        "error": err_msg,
                        "timestamp": datetime.utcnow().isoformat()
                    })
                    if len(self.errors) > 50:
                        self.errors.pop(0)
                        
                    last_error = err
                    print(f"[Orchestrator FAIL] Provider={name} | Method={method_name} | Attempt={attempt+1} | Error={err_msg}")
            
            print(f"[Orchestrator Fallback] Provider={name} failed both attempts. Switching to next provider.")

        raise Exception(f"All configured AI providers failed. Last error: {str(last_error)}")

    async def chat(self, messages: List[Dict[str, str]], trip_context: Dict[str, Any]) -> str:
        return await self._execute_with_fallback("chat", messages, trip_context)

    async def generate_itinerary(
        self,
        trip_details: Dict[str, Any],
        attractions: List[Dict[str, Any]],
        hotels: List[Dict[str, Any]],
        weather_forecast: Optional[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        return await self._execute_with_fallback("generate_itinerary", trip_details, attractions, hotels, weather_forecast)

    async def explain_expenses(self, settlements: Dict[str, Any], trip_name: str) -> str:
        return await self._execute_with_fallback("explain_expenses", settlements, trip_name)

    async def summarize(self, text: str) -> str:
        return await self._execute_with_fallback("summarize", text)

# Global orchestrator instance
ai_orchestrator = AIOrchestrator()
