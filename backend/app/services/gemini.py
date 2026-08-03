import httpx
import json
import asyncio
import time
import hashlib
from datetime import datetime
from typing import Dict, List, Optional, Any
from backend.app.config import settings

# Global structures for Gemini caching, rate-limiting, and serialization
_gemini_cache = {}
_last_gemini_request_time = 0.0
_gemini_request_lock = asyncio.Lock()

def get_cache_key(prompt: str, system_instruction: Optional[str], json_format: bool) -> str:
    key_str = f"{prompt}||{system_instruction or ''}||{json_format}"
    return hashlib.sha256(key_str.encode('utf-8')).hexdigest()

class GeminiService:
    @staticmethod
    async def call_gemini_api(prompt: str, system_instruction: Optional[str] = None, json_format: bool = False, feature_name: str = "General") -> str:
        """
        Low-level helper to make a REST call to the Gemini API with exponential backoff and quota diagnostics.
        """
        if not settings.GEMINI_API_KEY:
            return json.dumps({"error": "Gemini API key is not configured."}) if json_format else "Gemini API key is not configured."

        # 1. Check in-memory cache
        cache_key = get_cache_key(prompt, system_instruction, json_format)
        if cache_key in _gemini_cache:
            print(f"[GEMINI CACHE HIT] Feature={feature_name}")
            return _gemini_cache[cache_key]

        # 2. Enforce concurrency rate limiting (min 4.0s delay between requests to avoid 429 limits)
        async with _gemini_request_lock:
            global _last_gemini_request_time
            now = time.time()
            elapsed = now - _last_gemini_request_time
            if elapsed < 4.0:
                sleep_time = 4.0 - elapsed
                print(f"[GEMINI RATE LIMITER] Delaying request by {sleep_time:.2f}s for rate compliance...")
                await asyncio.sleep(sleep_time)
            _last_gemini_request_time = time.time()

        model_name = "gemini-2.0-flash"
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
        url = f"{endpoint}?key={settings.GEMINI_API_KEY}"
        
        contents = [
            {
                "parts": [
                    {"text": prompt}
                ]
            }
        ]
        
        payload = {
            "contents": contents,
            "generationConfig": {}
        }
        
        if system_instruction:
            payload["systemInstruction"] = {
                "parts": [
                    {"text": system_instruction}
                ]
            }

        if json_format:
            payload["generationConfig"]["responseMimeType"] = "application/json"

        retries = 3
        backoff_delays = [1.0, 2.0, 4.0]

        for attempt in range(retries + 1):
            timestamp = datetime.utcnow().isoformat()
            try:
                prompt_snippet = prompt[:1000] + "..." if len(prompt) > 1000 else prompt
                print(f"[GEMINI API REQUEST] Timestamp={timestamp} | Feature={feature_name} | Endpoint={endpoint} | Model={model_name} | Prompt={prompt_snippet} | SystemInstruction={system_instruction} | Json={json_format}")
                
                async with httpx.AsyncClient(timeout=30.0) as client:
                    response = await client.post(url, json=payload, headers={"Content-Type": "application/json"})
                    print(f"[GEMINI API RESPONSE STATUS]: {response.status_code} | Feature={feature_name} | Retry={attempt}")
                    
                    if response.status_code != 200:
                        error_text = response.text
                        is_rate_limit = (response.status_code == 429 or 
                                         "RESOURCE_EXHAUSTED" in error_text or 
                                         "rate limit" in error_text.lower() or 
                                         "quota" in error_text.lower())
                        
                        if is_rate_limit:
                            print(f"[Gemini Quota Check] Rate limit/quota exceeded: {error_text}")
                            if attempt < retries:
                                delay = backoff_delays[attempt]
                                print(f"[Gemini Retry] Backing off for {delay}s...")
                                await asyncio.sleep(delay)
                                continue
                            else:
                                raise Exception("Gemini API rate limit reached. Please try again after a few minutes.")
                        else:
                            if response.status_code == 400 and "API key not valid" in error_text:
                                print("[Gemini API Key Error] Invalid API Key config.")
                                raise Exception("Invalid Gemini API Key config.")
                            print(f"[GEMINI API RESPONSE ERROR BODY]: {error_text}")
                            response.raise_for_status()

                    data = response.json()
                    candidates = data.get("candidates", [])
                    if candidates:
                        parts = candidates[0].get("content", {}).get("parts", [])
                        if parts:
                            result_text = parts[0].get("text", "")
                            # Cache output
                            _gemini_cache[cache_key] = result_text
                            res_snippet = result_text[:1000] + "..." if len(result_text) > 1000 else result_text
                            print(f"[GEMINI API RESPONSE CONTENT] Feature={feature_name} | Content={res_snippet}")
                            return result_text
                    
                    return json.dumps({"error": "Failed to parse response."}) if json_format else "I apologize, but I couldn't process that request."
            except Exception as e:
                is_rate_limit = "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e) or "rate limit reached" in str(e).lower() or "quota" in str(e).lower()
                if is_rate_limit and attempt < retries:
                    delay = backoff_delays[attempt]
                    print(f"[Gemini Retry] Exception-based retry. Backing off for {delay}s...")
                    await asyncio.sleep(delay)
                    continue
                print(f"Gemini API call error on attempt {attempt}: {e}")
                if attempt == retries:
                    if is_rate_limit:
                        raise Exception("Gemini API rate limit reached. Please try again after a few minutes.")
                    raise e

        raise Exception("Gemini API rate limit reached. Please try again after a few minutes.")

    @staticmethod
    async def parse_voice_transcript(transcript: str, member_names: List[str]) -> Dict[str, Any]:
        """
        Parses a spoken voice expense entry using Gemini 1.5/2.0 Flash and returns valid JSON.
        """
        system_instruction = (
            "You are an expert expense parser. Analyze the transcription of a travel expense and output ONLY a valid raw JSON object. "
            "Do not include any explanations, markdown code blocks, or extra text."
        )

        prompt = f"""
        Analyze the following transcription of a travel expense entry:
        "{transcript}"

        Identify the expense details for the members of this trip: {', '.join(member_names)}.

        Format your extraction as a valid JSON object matching EXACTLY this expected schema:
        {{
          "expense_name": "Expense Name / short descriptive name (e.g. Seafood Dinner, Uber Ride, Petrol cost, Hotel Booking)",
          "category": "Map the expense to exactly one of: Hotel, Food, Transportation, Fuel, Shopping, Activities, Tickets, Medical, Emergency, Other",
          "total_amount": total expense amount as a float (numeric),
          "currency": "INR",
          "payers": [
            {{
              "name": "Name of the payer. Must match EXACTLY one of: {', '.join(member_names)}",
              "amount": amount paid by this payer as a float
            }}
          ],
          "participants": [
            {{
              "name": "Name of the participant. Must match EXACTLY one of: {', '.join(member_names)}",
              "amount": split share amount for this participant as a float
            }}
          ],
          "split_type": "equal" or "percentage" or "custom"
        }}

        Rules:
        1. Support various sentence structures and keywords such as: paid, spent, cost, bill, booking, fuel, shopping, restaurant, hotel, transport, movie, petrol.
        2. Single Payer: If one member paid, payers has 1 entry.
        3. Multiple Payers: If multiple members paid different amounts, extract all of them (e.g. "Rahul paid 1000 and Amit paid 2000").
        4. Split types:
           - "equal": split evenly among participants. If no participants are mentioned, split equally among ALL members: {', '.join(member_names)}.
           - "percentage": split by percentages (e.g. "split it 60% Rahul and 40% Amit"). Calculate the float amounts based on these percentages from the total_amount.
           - "custom": split by custom amounts (e.g. "Rahul owes 1000 and Amit owes 2000"). Extract the specified amounts directly.
        5. The sum of payer amounts must equal the total_amount.
        6. The sum of participant split amounts must equal the total_amount.
        7. Return ONLY the raw JSON object. Do not wrap it in markdown tags or include explanations.
        """

        raw_response = await GeminiService.call_gemini_api(
            prompt=prompt,
            system_instruction=system_instruction,
            json_format=True,
            feature_name="VoiceParser"
        )

        clean_response = raw_response.strip()
        
        # Strip markdown code blocks like ```json or ``` if present
        import re
        match_json = re.search(r'```(?:json)?\s*(\{.*?\})\s*```', clean_response, re.DOTALL)
        if match_json:
            clean_response = match_json.group(1).strip()
        elif clean_response.startswith("```"):
            lines = clean_response.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip().startswith("```"):
                lines = lines[:-1]
            clean_response = "\n".join(lines).strip()

        # Log details before parsing
        print(f"[Gemini Voice Parser] Raw response:\n{raw_response}")
        print(f"[Gemini Voice Parser] Clean response:\n{clean_response}")

        # Validate JSON format before parsing
        try:
            parsed = json.loads(clean_response)
        except Exception as je:
            print(f"[Gemini Parsing Error] Failed to parse JSON: {je}. Raw response: {raw_response}")
            raise Exception(f"Failed to parse structured JSON from Gemini: {str(je)}")

        # Map response fields (reuse OllamaService._map_response_fields or implement it)
        from backend.app.services.ollama import OllamaService
        return OllamaService._map_response_fields(parsed)

    @staticmethod
    async def parse_receipt_text(raw_text: str) -> Dict[str, Any]:
        """
        Structures OCR receipt raw text using Gemini 1.5/2.0 Flash.
        """
        system_instruction = (
            "You are an expert financial receipt extractor. Output ONLY a valid raw JSON object matching the requested schema. "
            "Do not include any explanations, markdown code blocks, or extra text."
        )

        prompt = f"""
        Analyze the following raw OCR text extracted from a travel receipt:
        ---
        {raw_text}
        ---

        Extract the following details as a valid JSON object matching this schema:
        {{
          "merchant_name": "Name of the restaurant, shop, hotel or vendor",
          "invoice_number": "Invoice or bill number if found, else null",
          "date": "YYYY-MM-DD format (convert any relative or word dates, default to null if not found)",
          "time": "HH:MM or HH:MM:SS format if found, else null",
          "amount": total bill amount as a float (numeric),
          "currency": "INR",
          "tax": tax amount as a float (numeric or null if not found),
          "items": [
            {{
              "name": "Item description or name",
              "amount": item total cost as a float
            }}
          ],
          "payment_method": "payment method if found (e.g. Card, Cash, UPI, NetBanking, GPay, PhonePe), else null",
          "category": "Map the expense to exactly one of these: Hotel, Food, Transportation, Fuel, Shopping, Activities, Tickets, Medical, Emergency, Other"
        }}
        Return ONLY the raw JSON object. Do not wrap it in markdown tags or include explanations.
        """

        raw_response = await GeminiService.call_gemini_api(
            prompt=prompt,
            system_instruction=system_instruction,
            json_format=True,
            feature_name="OCRParser"
        )

        clean_response = raw_response.strip()
        import re
        match_json = re.search(r'```(?:json)?\s*(\{.*?\})\s*```', clean_response, re.DOTALL)
        if match_json:
            clean_response = match_json.group(1).strip()
        elif clean_response.startswith("```"):
            lines = clean_response.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip().startswith("```"):
                lines = lines[:-1]
            clean_response = "\n".join(lines).strip()

        print(f"[Gemini OCR Parser] Raw response:\n{raw_response}")
        print(f"[Gemini OCR Parser] Clean response:\n{clean_response}")

        try:
            parsed = json.loads(clean_response)
        except Exception as je:
            print(f"[Gemini OCR Parsing Error] Failed to parse JSON: {je}. Raw response: {raw_response}")
            raise Exception(f"Failed to parse structured JSON from Gemini: {str(je)}")

        if "merchant_name" in parsed:
            parsed["expense_name"] = parsed["merchant_name"]
            parsed["title"] = parsed["merchant_name"]

        from backend.app.services.ollama import OllamaService
        return OllamaService._map_response_fields(parsed)

    @staticmethod
    async def merge_ocr_and_voice(ocr_data: Dict[str, Any], voice_transcript: str, member_names: List[str]) -> Dict[str, Any]:
        """
        Merges parsed OCR details with parameters extracted from a voice note transcript.
        """
        system_instruction = (
            "You are an expert expense intelligence system. Merge the details from an OCR receipt and a voice note "
            "into a single valid JSON object. Do not include markdown code blocks or explanations."
        )

        prompt = f"""
        You are given OCR-parsed receipt details:
        {json.dumps(ocr_data, indent=2)}

        And a voice transcription describing how this expense was paid and split:
        "{voice_transcript}"

        The members participating in this trip are: {', '.join(member_names)}.

        Tasks:
        1. Resolve who paid the bill ('payer_name'):
           - Identify the name from the voice transcript that matches one of the trip members: {', '.join(member_names)}.
           - If not mentioned in the voice note, default to null.
        2. Resolve who shared the expense ('participants'):
           - Identify which trip members participated. If the voice note says "split equally between Monu, Sonu, Apeksha, Gayatri" or "shared by Rahul, Alice, Bob", resolve these to list of names.
           - If no participants are mentioned, or the voice note says "split equally", default to all trip members: {', '.join(member_names)}.
        3. Resolve the split type ('split_type'):
           - If the voice note says "split equally" or "equally", use "Equal".
           - If the voice note says "percentage" or mentions percentages (e.g. "Rahul 60% and Alice 40%"), use "Percentage".
           - If the voice note says "custom" or mentions custom amounts (e.g. "Rahul owes 1000 and Bob owes 500"), use "Custom".
           - Default to "Equal" if not specified.
        4. Preserve all other fields from the OCR receipt (merchant_name, invoice_number, date, time, amount, currency, tax, items, payment_method, category). If the voice note mentions updates to amount, merchant, or category, update them.

        Format your merged response as a valid JSON object matching this schema:
        {{
          "merchant_name": "Name of the merchant",
          "invoice_number": "Invoice or bill number if found, else null",
          "date": "YYYY-MM-DD",
          "time": "HH:MM or null",
          "amount": total bill amount as a float,
          "currency": "INR",
          "tax": tax amount as a float or null,
          "items": [
            {{
              "name": "Item description",
              "amount": item cost as float
            }}
          ],
          "payment_method": "payment method (e.g. UPI, Card, Cash)",
          "category": "Hotel, Food, Transportation, Fuel, Shopping, Activities, Tickets, Medical, Emergency, Other",
          "payer_name": "Name of the payer (Must match exactly one of: {', '.join(member_names)}) or null",
          "participants": ["List of names matching trip members participating"],
          "split_type": "Equal or Percentage or Custom"
        }}
        Return ONLY the raw JSON object.
        """

        raw_response = await GeminiService.call_gemini_api(
            prompt=prompt,
            system_instruction=system_instruction,
            json_format=True,
            feature_name="OCR_Voice_Merger"
        )

        clean_response = raw_response.strip()
        import re
        match_json = re.search(r'```(?:json)?\s*(\{.*?\})\s*```', clean_response, re.DOTALL)
        if match_json:
            clean_response = match_json.group(1).strip()
        elif clean_response.startswith("```"):
            lines = clean_response.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip().startswith("```"):
                lines = lines[:-1]
            clean_response = "\n".join(lines).strip()

        print(f"[Gemini OCR-Voice Merger] Raw response:\n{raw_response}")
        print(f"[Gemini OCR-Voice Merger] Clean response:\n{clean_response}")

        try:
            parsed = json.loads(clean_response)
        except Exception as je:
            print(f"[Gemini OCR-Voice Merger Error] Failed to parse JSON: {je}. Raw response: {raw_response}")
            raise Exception(f"Failed to parse merged JSON from Gemini: {str(je)}")

        from backend.app.services.ollama import OllamaService
        return OllamaService._map_response_fields(parsed)

    @staticmethod
    async def generate_itinerary(trip_details: Dict, attractions: List[Dict], hotels: List[Dict], weather_forecast: Optional[Dict] = None) -> Dict:
        """
        Generate a day-wise itinerary in JSON format based on trip duration, budget, attractions, hotels, and weather.
        """
        days = (trip_details["end_date"] - trip_details["start_date"]).days + 1
        
        attractions_summary = "\n".join([f"- {a['name']} ({a['category']}): {a.get('description', '')[:100]}" for a in attractions[:10]])
        hotels_summary = "\n".join([f"- {h['name']} at {h.get('address', '')}" for h in hotels[:5]])

        weather_summary = "No weather forecast available."
        if weather_forecast and "forecast" in weather_forecast:
            weather_summary = "\n".join([f"- {day.get('day', '')} ({day.get('short_date', '')}): Avg Temp {day.get('temp', 25)}°C, {day.get('description', 'clear')}" for day in weather_forecast["forecast"]])

        system_instruction = (
            "You are an expert AI Travel Planner. Your goal is to generate a highly detailed, realistic, "
            "and logical daily itinerary for a user's trip. You MUST reply ONLY with a valid JSON array "
            "matching the requested schema. Do not wrap the JSON in ```json or any other text markdown."
        )

        prompt = f"""
        Generate a detailed day-wise itinerary for a trip with these specifications:
        - Trip Name: {trip_details['name']}
        - Source: {trip_details['source']}
        - Destination: {trip_details['destination']}
        - Duration: {days} Days (from {trip_details['start_date']} to {trip_details['end_date']})
        - Budget: {trip_details['budget']} {trip_details['currency']}
        - Number of Travelers: {trip_details['number_of_travelers']}
        - Description: {trip_details['description'] or 'No description provided.'}

        Nearby Hotels Available:
        {hotels_summary}

        Attractions of Interest:
        {attractions_summary}

        Destination Weather Forecast:
        {weather_summary}

        Generate a JSON array of days. The schema of the JSON array MUST be:
        [
          {{
            "day_number": 1,
            "theme": "Theme of the day (e.g. Arrival & Beach Walk)",
            "activities": [
              {{
                "time": "e.g., 09:00 AM",
                "title": "Activity name",
                "description": "Short explanation of the activity",
                "location": "Location name or Address"
              }}
            ]
          }}
        ]
        Create {days} days of activities. For each day, the activities list MUST cover Breakfast, Places to Visit, Lunch, Activities, and Dinner. Ensure activities are logically ordered (morning to night).
        """

        raw_response = await GeminiService.call_gemini_api(prompt, system_instruction, json_format=True, feature_name="Itinerary")
        try:
            return json.loads(raw_response)
        except Exception as e:
            print(f"Failed to parse Gemini itinerary response: {e}. Raw response: {raw_response}")
            return [
                {
                    "day_number": i + 1,
                    "theme": f"Explore {trip_details['destination']} - Day {i + 1}",
                    "activities": [
                        {"time": "09:00 AM", "title": "Breakfast", "description": "Enjoy local breakfast at your hotel.", "location": "Hotel"},
                        {"time": "10:30 AM", "title": "Sightseeing", "description": f"Visit the local spots around {trip_details['destination']}.", "location": trip_details['destination']},
                        {"time": "01:00 PM", "title": "Lunch", "description": "Try local delicacies at a nearby restaurant.", "location": "Local Restaurant"},
                        {"time": "03:30 PM", "title": "Leisure & Exploration", "description": "Relax and buy souvenirs.", "location": "City Center"},
                        {"time": "07:30 PM", "title": "Dinner & Rest", "description": "Have a hearty dinner and rest for the next day.", "location": "Local Eatery"}
                    ]
                } for i in range(days)
            ]

    @staticmethod
    async def chat_response(message: str, history: List[Dict], trip_context: Dict) -> str:
        """
        Chatbot travel assistant response. Feeds context of the current trip into the prompt.
        """
        system_instruction = (
            "You are a helpful, professional, and friendly travel assistant chatbot for the 'AI Smart Trip Planner' application. "
            "You have access to the details of the user's current trip. Help them answer questions, provide budget-friendly suggestions, "
            "give tips on packing, weather, currency exchange, local culture, and make travel recommendations. "
            "Keep your answers concise, clear, and engaging. Use markdown for lists and bolding."
        )

        history_prompt = ""
        for h in history[-10:]:
            role_name = "User" if h["role"] == "user" else "Assistant"
            history_prompt += f"{role_name}: {h['content']}\n"

        prompt = f"""
        Context for the Current Trip:
        - Trip Name: {trip_context['name']}
        - Source: {trip_context['source']}
        - Destination: {trip_context['destination']}
        - Dates: {trip_context['start_date']} to {trip_context['end_date']}
        - Budget: {trip_context['budget']} {trip_context['currency']}
        - Travelers: {trip_context['number_of_travelers']}
        - Description: {trip_context['description'] or 'None'}
        - Total Spent So Far: {trip_context['total_spent']} {trip_context['currency']}
        - Current Itinerary Summary: {trip_context.get('itinerary_summary', 'Not generated yet.')}

        Chat History:
        {history_prompt}
        User: {message}
        Assistant:
        """

        return await GeminiService.call_gemini_api(prompt, system_instruction, json_format=False, feature_name="Chatbot")

    @staticmethod
    async def call_gemini_multimodal_api(
        prompt: str,
        file_b64: str,
        mime_type: str,
        system_instruction: Optional[str] = None,
        json_format: bool = False,
        feature_name: str = "Multimodal"
    ) -> str:
        """
        Sends an image or audio file along with a prompt to Gemini API with exponential retry mechanism.
        """
        if not settings.GEMINI_API_KEY:
            return json.dumps({"error": "Gemini API key is not configured."}) if json_format else "Gemini API key is not configured."

        # Enforce rate limiter
        async with _gemini_request_lock:
            global _last_gemini_request_time
            now = time.time()
            elapsed = now - _last_gemini_request_time
            if elapsed < 4.0:
                sleep_time = 4.0 - elapsed
                print(f"[GEMINI RATE LIMITER] Delaying request by {sleep_time:.2f}s for rate compliance...")
                await asyncio.sleep(sleep_time)
            _last_gemini_request_time = time.time()

        model_name = "gemini-2.0-flash"
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
        url = f"{endpoint}?key={settings.GEMINI_API_KEY}"
        
        contents = [
            {
                "parts": [
                    {"text": prompt},
                    {
                        "inlineData": {
                            "mimeType": mime_type,
                            "data": file_b64
                        }
                    }
                ]
            }
        ]
        
        payload = {
            "contents": contents,
            "generationConfig": {}
        }

        if system_instruction:
            payload["systemInstruction"] = {
                "parts": [
                    {"text": system_instruction}
                ]
            }

        if json_format:
            payload["generationConfig"]["responseMimeType"] = "application/json"

        retries = 3
        backoff_delays = [1.0, 2.0, 4.0]

        for attempt in range(retries + 1):
            timestamp = datetime.utcnow().isoformat()
            try:
                prompt_snippet = prompt[:1000] + "..." if len(prompt) > 1000 else prompt
                print(f"[GEMINI MULTIMODAL REQUEST] Timestamp={timestamp} | Feature={feature_name} | Model={model_name} | Prompt={prompt_snippet} | MimeType={mime_type}")
                
                async with httpx.AsyncClient(timeout=60.0) as client:
                    response = await client.post(url, json=payload, headers={"Content-Type": "application/json"})
                    print(f"[GEMINI MULTIMODAL RESPONSE STATUS]: {response.status_code} | Feature={feature_name} | Retry={attempt}")
                    
                    if response.status_code != 200:
                        error_text = response.text
                        is_rate_limit = (response.status_code == 429 or 
                                         "RESOURCE_EXHAUSTED" in error_text or 
                                         "rate limit" in error_text.lower() or 
                                         "quota" in error_text.lower())
                        
                        if is_rate_limit:
                            print(f"[Gemini Quota Check] Rate limit/quota exceeded: {error_text}")
                            if attempt < retries:
                                delay = backoff_delays[attempt]
                                print(f"[Gemini Retry] Backing off for {delay}s...")
                                await asyncio.sleep(delay)
                                continue
                            else:
                                raise Exception("Gemini API rate limit reached. Please try again after a few minutes.")
                        else:
                            if response.status_code == 400 and "API key not valid" in error_text:
                                print("[Gemini API Key Error] Invalid API Key config.")
                                raise Exception("Invalid Gemini API Key config.")
                            print(f"[GEMINI MULTIMODAL API ERROR BODY]: {error_text}")
                            response.raise_for_status()
                        
                    data = response.json()
                    candidates = data.get("candidates", [])
                    if candidates:
                        parts = candidates[0].get("content", {}).get("parts", [])
                        if parts:
                            result_text = parts[0].get("text", "")
                            res_snippet = result_text[:1000] + "..." if len(result_text) > 1000 else result_text
                            print(f"[GEMINI MULTIMODAL RESPONSE CONTENT] Feature={feature_name} | Content={res_snippet}")
                            return result_text
                    
                    return json.dumps({"error": "Failed to parse response."}) if json_format else "I apologize, but I couldn't process that request."
            except Exception as e:
                is_rate_limit = "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e) or "rate limit reached" in str(e).lower() or "quota" in str(e).lower()
                if is_rate_limit and attempt < retries:
                    delay = backoff_delays[attempt]
                    print(f"[Gemini Retry] Exception-based retry. Backing off for {delay}s...")
                    await asyncio.sleep(delay)
                    continue
                print(f"Gemini Multimodal API call error on attempt {attempt}: {e}")
                if attempt == retries:
                    if is_rate_limit:
                        raise Exception("Gemini API rate limit reached. Please try again after a few minutes.")
                    raise e

        raise Exception("Gemini API rate limit reached. Please try again after a few minutes.")
