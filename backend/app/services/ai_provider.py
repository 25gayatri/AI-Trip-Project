import json
import httpx
from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional
from backend.app.config import settings

class AIProvider(ABC):
    @abstractmethod
    async def chat(self, messages: List[Dict[str, str]], trip_context: Dict[str, Any]) -> tuple[str, int]:
        """
        Chat assistant response.
        Returns: (response_text, token_usage)
        """
        pass

    @abstractmethod
    async def generate_itinerary(
        self,
        trip_details: Dict[str, Any],
        attractions: List[Dict[str, Any]],
        hotels: List[Dict[str, Any]],
        weather_forecast: Optional[Dict[str, Any]]
    ) -> tuple[List[Dict[str, Any]], int]:
        """
        Generate daily itinerary list.
        Returns: (itinerary_days_list, token_usage)
        """
        pass

    @abstractmethod
    async def explain_expenses(self, settlements: Dict[str, Any], trip_name: str) -> tuple[str, int]:
        """
        Explain debt settlements.
        Returns: (explanation_text, token_usage)
        """
        pass

    @abstractmethod
    async def summarize(self, text: str) -> tuple[str, int]:
        """
        Summarize a text block.
        Returns: (summary_text, token_usage)
        """
        pass


class OllamaProvider(AIProvider):
    async def _call_api(self, prompt: str, system_instruction: Optional[str] = None, json_format: bool = False) -> tuple[str, int]:
        url = f"{settings.OLLAMA_URL}/api/generate"
        payload = {
            "model": settings.OLLAMA_MODEL,
            "prompt": prompt,
            "stream": False
        }
        if system_instruction:
            payload["system"] = system_instruction
        if json_format:
            payload["format"] = "json"

        async with httpx.AsyncClient(timeout=45.0) as client:
            response = await client.post(url, json=payload, headers={"Content-Type": "application/json"})
            response.raise_for_status()
            data = response.json()
            text = data.get("response", "").strip()
            
            # Ollama token metrics
            prompt_tokens = data.get("prompt_eval_count", 0)
            completion_tokens = data.get("eval_count", 0)
            total_tokens = prompt_tokens + completion_tokens
            
            return text, total_tokens

    async def chat(self, messages: List[Dict[str, str]], trip_context: Dict[str, Any]) -> tuple[str, int]:
        system_instruction = (
            "You are a helpful, professional, and friendly travel assistant chatbot for the 'AI Smart Trip Planner' application. "
            "You have access to the details of the user's current trip. Help them answer questions, provide budget-friendly suggestions, "
            "give tips on packing, weather, currency exchange, local culture, and make travel recommendations. "
            "Keep your answers concise, clear, and engaging. Use markdown for lists and bolding."
        )
        
        history_prompt = ""
        for msg in messages[-10:]:
            role_name = "User" if msg["role"] == "user" else "Assistant"
            history_prompt += f"{role_name}: {msg['content']}\n"

        prompt = f"""
        Context for the Current Trip:
        - Trip Name: {trip_context.get('name')}
        - Source: {trip_context.get('source')}
        - Destination: {trip_context.get('destination')}
        - Dates: {trip_context.get('start_date')} to {trip_context.get('end_date')}
        - Budget: {trip_context.get('budget')} {trip_context.get('currency')}
        - Travelers: {trip_context.get('number_of_travelers')}
        - Description: {trip_context.get('description') or 'None'}
        - Total Spent So Far: {trip_context.get('total_spent')} {trip_context.get('currency')}
        - Current Itinerary Summary: {trip_context.get('itinerary_summary', 'Not generated yet.')}

        Chat History:
        {history_prompt}
        Assistant:
        """
        return await self._call_api(prompt, system_instruction)

    async def generate_itinerary(
        self,
        trip_details: Dict[str, Any],
        attractions: List[Dict[str, Any]],
        hotels: List[Dict[str, Any]],
        weather_forecast: Optional[Dict[str, Any]]
    ) -> tuple[List[Dict[str, Any]], int]:
        try:
            start_date = trip_details["start_date"]
            end_date = trip_details["end_date"]
            if isinstance(start_date, str):
                from datetime import datetime
                d1 = datetime.strptime(start_date.split("T")[0], "%Y-%m-%d").date()
                d2 = datetime.strptime(end_date.split("T")[0], "%Y-%m-%d").date()
                days = (d2 - d1).days + 1
            else:
                days = (end_date - start_date).days + 1
        except Exception:
            days = 3

        attractions_summary = "\n".join([f"- {a['name']} ({a['category']}): {a.get('description', '')[:100]}" for a in attractions[:10]])
        hotels_summary = "\n".join([f"- {h['name']} at {h.get('address', '')}" for h in hotels[:5]])

        weather_summary = "No weather forecast available."
        if weather_forecast and "forecast" in weather_forecast:
            weather_summary = "\n".join([
                f"- {day.get('day', '')} ({day.get('short_date', '')}): Avg Temp {day.get('temp', 25)}°C, {day.get('description', 'clear')}" 
                for day in weather_forecast["forecast"]
            ])

        prompt = f"""
        Generate a detailed day-wise itinerary for a trip with these specifications:
        - Trip Name: {trip_details['name']}
        - Source: {trip_details['source']}
        - Destination: {trip_details['destination']}
        - Duration: {days} Days
        - Budget: {trip_details['budget']} {trip_details['currency']}

        Nearby Hotels Available:
        {hotels_summary}

        Attractions:
        {attractions_summary}

        Weather:
        {weather_summary}

        Generate a JSON array of days. The schema of the JSON array MUST be:
        [
          {{
            "day_number": 1,
            "theme": "Theme of the day",
            "activities": [
              {{
                "time": "09:00 AM",
                "title": "Activity name",
                "description": "Short explanation",
                "location": "Location name"
              }}
            ]
          }}
        ]
        Create {days} days. Return ONLY valid JSON array matching the requested schema.
        """
        text, tokens = await self._call_api(
            prompt=prompt,
            system_instruction="You are an expert travel planner. Output ONLY valid JSON matching the requested schema.",
            json_format=True
        )
        
        # Clean text
        clean = text.strip()
        if clean.startswith("```"):
            lines = clean.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].startswith("```"):
                lines = lines[:-1]
            clean = "\n".join(lines).strip()

        return json.loads(clean), tokens

    async def explain_expenses(self, settlements: Dict[str, Any], trip_name: str) -> tuple[str, int]:
        prompt = f"""
        Analyze these trip settlements for the trip '{trip_name}':
        Net Balances: {json.dumps(settlements.get('balances', {}))}
        Suggested Transfers: {json.dumps(settlements.get('transactions', []))}

        Explain these transactions in friendly, simple, bullet-pointed sentences explaining who needs to pay whom and why, and summarize the overall balance.
        Keep the explanation engaging and concise.
        """
        return await self._call_api(prompt)

    async def summarize(self, text: str) -> tuple[str, int]:
        prompt = f"""
        Summarize the following text in 2-3 engaging, clear bullet points or sentences:
        "{text}"
        """
        return await self._call_api(prompt, system_instruction="You are an expert summarization assistant. Summarize the provided text concisely.")


class GroqProvider(AIProvider):
    async def _call_api(self, messages: List[Dict[str, str]], json_format: bool = False) -> tuple[str, int]:
        if not settings.GROQ_API_KEY:
            raise Exception("Groq API key is not configured.")

        url = f"{settings.GROQ_URL}/chat/completions"
        headers = {
            "Authorization": f"Bearer {settings.GROQ_API_KEY}",
            "Content-Type": "application/json"
        }
        payload = {
            "model": settings.GROQ_MODEL,
            "messages": messages,
            "temperature": 0.2
        }
        if json_format:
            payload["response_format"] = {"type": "json_object"}

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(url, json=payload, headers=headers)
            response.raise_for_status()
            data = response.json()
            
            choices = data.get("choices", [])
            text = ""
            if choices:
                text = choices[0].get("message", {}).get("content", "").strip()

            usage = data.get("usage", {})
            prompt_tokens = usage.get("prompt_tokens", 0)
            completion_tokens = usage.get("completion_tokens", 0)
            total_tokens = prompt_tokens + completion_tokens

            return text, total_tokens

    async def chat(self, messages: List[Dict[str, str]], trip_context: Dict[str, Any]) -> tuple[str, int]:
        system_instruction = (
            "You are a helpful, professional, and friendly travel assistant chatbot for the 'AI Smart Trip Planner' application. "
            "You have access to the details of the user's current trip. Help them answer questions, provide budget-friendly suggestions, "
            "give tips on packing, weather, currency exchange, local culture, and make travel recommendations. "
            "Keep your answers concise, clear, and engaging. Use markdown for lists and bolding."
        )

        formatted_messages = [{"role": "system", "content": system_instruction}]
        
        # Add context as first user message
        context_str = f"""
        Context for the Current Trip:
        - Trip Name: {trip_context.get('name')}
        - Source: {trip_context.get('source')}
        - Destination: {trip_context.get('destination')}
        - Dates: {trip_context.get('start_date')} to {trip_context.get('end_date')}
        - Budget: {trip_context.get('budget')} {trip_context.get('currency')}
        - Travelers: {trip_context.get('number_of_travelers')}
        - Description: {trip_context.get('description') or 'None'}
        - Total Spent So Far: {trip_context.get('total_spent')} {trip_context.get('currency')}
        - Current Itinerary Summary: {trip_context.get('itinerary_summary', 'Not generated yet.')}
        """
        formatted_messages.append({"role": "user", "content": f"Here is the trip context:\n{context_str}\nPlease acknowledge."})
        formatted_messages.append({"role": "assistant", "content": "Understood. I have loaded the trip details and am ready to assist."})

        # Add history
        for msg in messages[-10:]:
            formatted_messages.append({"role": msg["role"], "content": msg["content"]})

        return await self._call_api(formatted_messages)

    async def generate_itinerary(
        self,
        trip_details: Dict[str, Any],
        attractions: List[Dict[str, Any]],
        hotels: List[Dict[str, Any]],
        weather_forecast: Optional[Dict[str, Any]]
    ) -> tuple[List[Dict[str, Any]], int]:
        try:
            start_date = trip_details["start_date"]
            end_date = trip_details["end_date"]
            if isinstance(start_date, str):
                from datetime import datetime
                d1 = datetime.strptime(start_date.split("T")[0], "%Y-%m-%d").date()
                d2 = datetime.strptime(end_date.split("T")[0], "%Y-%m-%d").date()
                days = (d2 - d1).days + 1
            else:
                days = (end_date - start_date).days + 1
        except Exception:
            days = 3

        attractions_summary = "\n".join([f"- {a['name']} ({a['category']}): {a.get('description', '')[:100]}" for a in attractions[:10]])
        hotels_summary = "\n".join([f"- {h['name']} at {h.get('address', '')}" for h in hotels[:5]])

        weather_summary = "No weather forecast available."
        if weather_forecast and "forecast" in weather_forecast:
            weather_summary = "\n".join([
                f"- {day.get('day', '')} ({day.get('short_date', '')}): Avg Temp {day.get('temp', 25)}°C, {day.get('description', 'clear')}" 
                for day in weather_forecast["forecast"]
            ])

        system_instruction = (
            "You are an expert AI Travel Planner. Your goal is to generate a highly detailed, realistic, "
            "and logical daily itinerary for a user's trip. You MUST reply ONLY with a valid JSON array "
            "matching the requested schema."
        )

        prompt = f"""
        Generate a detailed day-wise itinerary for a trip with these specifications:
        - Trip Name: {trip_details['name']}
        - Source: {trip_details['source']}
        - Destination: {trip_details['destination']}
        - Duration: {days} Days
        - Budget: {trip_details['budget']} {trip_details['currency']}

        Nearby Hotels Available:
        {hotels_summary}

        Attractions:
        {attractions_summary}

        Weather:
        {weather_summary}

        Generate a JSON array of days. The schema of the JSON array MUST be:
        [
          {{
            "day_number": 1,
            "theme": "Theme of the day",
            "activities": [
              {{
                "time": "09:00 AM",
                "title": "Activity name",
                "description": "Short explanation",
                "location": "Location name"
              }}
            ]
          }}
        ]
        Create {days} days. Return ONLY valid JSON array matching the requested schema.
        """

        messages = [
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": prompt}
        ]
        text, tokens = await self._call_api(messages, json_format=True)
        return json.loads(text.strip()), tokens

    async def explain_expenses(self, settlements: Dict[str, Any], trip_name: str) -> tuple[str, int]:
        system_instruction = "You are a friendly and helpful travel expense assistant. Explain settlements/debts clearly and concisely."
        prompt = f"""
        Analyze these trip settlements for the trip '{trip_name}':
        Net Balances: {json.dumps(settlements.get('balances', {}))}
        Suggested Transfers: {json.dumps(settlements.get('transactions', []))}

        Explain these transactions in friendly, simple, bullet-pointed sentences explaining who needs to pay whom and why, and summarize the overall balance.
        Keep the explanation engaging and concise.
        """
        messages = [
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": prompt}
        ]
        return await self._call_api(messages)

    async def summarize(self, text: str) -> tuple[str, int]:
        system_instruction = "You are an expert summarization assistant. Summarize the provided text concisely."
        prompt = f"""
        Summarize the following text in 2-3 engaging, clear bullet points or sentences:
        "{text}"
        """
        messages = [
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": prompt}
        ]
        return await self._call_api(messages)


class GeminiProvider(AIProvider):
    async def _call_api(self, prompt: str, system_instruction: Optional[str] = None, json_format: bool = False) -> tuple[str, int]:
        if not settings.GEMINI_API_KEY:
            raise Exception("Gemini API key is not configured.")

        model_name = "gemini-2.0-flash"
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={settings.GEMINI_API_KEY}"
        
        payload = {
            "contents": [
                {
                    "parts": [{"text": prompt}]
                }
            ],
            "generationConfig": {}
        }
        if system_instruction:
            payload["systemInstruction"] = {
                "parts": [{"text": system_instruction}]
            }
        if json_format:
            payload["generationConfig"]["responseMimeType"] = "application/json"

        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(url, json=payload, headers={"Content-Type": "application/json"})
            response.raise_for_status()
            data = response.json()

            candidates = data.get("candidates", [])
            text = ""
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                if parts:
                    text = parts[0].get("text", "").strip()

            usage = data.get("usageMetadata", {})
            prompt_tokens = usage.get("promptTokenCount", 0)
            completion_tokens = usage.get("candidatesTokenCount", 0)
            total_tokens = prompt_tokens + completion_tokens

            return text, total_tokens

    async def chat(self, messages: List[Dict[str, str]], trip_context: Dict[str, Any]) -> tuple[str, int]:
        system_instruction = (
            "You are a helpful, professional, and friendly travel assistant chatbot for the 'AI Smart Trip Planner' application. "
            "You have access to the details of the user's current trip. Help them answer questions, provide budget-friendly suggestions, "
            "give tips on packing, weather, currency exchange, local culture, and make travel recommendations. "
            "Keep your answers concise, clear, and engaging. Use markdown for lists and bolding."
        )

        history_prompt = ""
        for msg in messages[-10:]:
            role_name = "User" if msg["role"] == "user" else "Assistant"
            history_prompt += f"{role_name}: {msg['content']}\n"

        prompt = f"""
        Context for the Current Trip:
        - Trip Name: {trip_context.get('name')}
        - Source: {trip_context.get('source')}
        - Destination: {trip_context.get('destination')}
        - Dates: {trip_context.get('start_date')} to {trip_context.get('end_date')}
        - Budget: {trip_context.get('budget')} {trip_context.get('currency')}
        - Travelers: {trip_context.get('number_of_travelers')}
        - Description: {trip_context.get('description') or 'None'}
        - Total Spent So Far: {trip_context.get('total_spent')} {trip_context.get('currency')}
        - Current Itinerary Summary: {trip_context.get('itinerary_summary', 'Not generated yet.')}

        Chat History:
        {history_prompt}
        Assistant:
        """
        return await self._call_api(prompt, system_instruction)

    async def generate_itinerary(
        self,
        trip_details: Dict[str, Any],
        attractions: List[Dict[str, Any]],
        hotels: List[Dict[str, Any]],
        weather_forecast: Optional[Dict[str, Any]]
    ) -> tuple[List[Dict[str, Any]], int]:
        try:
            start_date = trip_details["start_date"]
            end_date = trip_details["end_date"]
            if isinstance(start_date, str):
                from datetime import datetime
                d1 = datetime.strptime(start_date.split("T")[0], "%Y-%m-%d").date()
                d2 = datetime.strptime(end_date.split("T")[0], "%Y-%m-%d").date()
                days = (d2 - d1).days + 1
            else:
                days = (end_date - start_date).days + 1
        except Exception:
            days = 3

        attractions_summary = "\n".join([f"- {a['name']} ({a['category']}): {a.get('description', '')[:100]}" for a in attractions[:10]])
        hotels_summary = "\n".join([f"- {h['name']} at {h.get('address', '')}" for h in hotels[:5]])

        weather_summary = "No weather forecast available."
        if weather_forecast and "forecast" in weather_forecast:
            weather_summary = "\n".join([
                f"- {day.get('day', '')} ({day.get('short_date', '')}): Avg Temp {day.get('temp', 25)}°C, {day.get('description', 'clear')}" 
                for day in weather_forecast["forecast"]
            ])

        system_instruction = (
            "You are an expert AI Travel Planner. Your goal is to generate a highly detailed, realistic, "
            "and logical daily itinerary for a user's trip. You MUST reply ONLY with a valid JSON array "
            "matching the requested schema."
        )

        prompt = f"""
        Generate a detailed day-wise itinerary for a trip with these specifications:
        - Trip Name: {trip_details['name']}
        - Source: {trip_details['source']}
        - Destination: {trip_details['destination']}
        - Duration: {days} Days
        - Budget: {trip_details['budget']} {trip_details['currency']}

        Nearby Hotels Available:
        {hotels_summary}

        Attractions:
        {attractions_summary}

        Weather:
        {weather_summary}

        Generate a JSON array of days. The schema of the JSON array MUST be:
        [
          {{
            "day_number": 1,
            "theme": "Theme of the day",
            "activities": [
              {{
                "time": "09:00 AM",
                "title": "Activity name",
                "description": "Short explanation",
                "location": "Location name"
              }}
            ]
          }}
        ]
        Create {days} days. Return ONLY valid JSON array matching the requested schema.
        """
        text, tokens = await self._call_api(prompt, system_instruction, json_format=True)
        return json.loads(text.strip()), tokens

    async def explain_expenses(self, settlements: Dict[str, Any], trip_name: str) -> tuple[str, int]:
        system_instruction = "You are a friendly and helpful travel expense assistant. Explain settlements/debts clearly and concisely."
        prompt = f"""
        Analyze these trip settlements for the trip '{trip_name}':
        Net Balances: {json.dumps(settlements.get('balances', {}))}
        Suggested Transfers: {json.dumps(settlements.get('transactions', []))}

        Explain these transactions in friendly, simple, bullet-pointed sentences explaining who needs to pay whom and why, and summarize the overall balance.
        Keep the explanation engaging and concise.
        """
        return await self._call_api(prompt, system_instruction)

    async def summarize(self, text: str) -> tuple[str, int]:
        system_instruction = "You are an expert summarization assistant. Summarize the provided text concisely."
        prompt = f"""
        Summarize the following text in 2-3 engaging, clear bullet points or sentences:
        "{text}"
        """
        return await self._call_api(prompt, system_instruction)
