import httpx
import json
import time
from datetime import datetime
from typing import Dict, List, Optional, Any
from backend.app.config import settings

class OllamaService:
    @staticmethod
    async def verify_ollama_availability() -> None:
        """
        Verify if Ollama is running and if the target model is installed.
        """
        url = f"{settings.OLLAMA_URL}/api/tags"
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                response = await client.get(url)
                if response.status_code != 200:
                    raise Exception("Ollama is not running. Start Ollama and try again.")
                
                models = response.json().get("models", [])
                model_names = [m.get("name") for m in models]
                
                target = settings.OLLAMA_MODEL
                has_model = False
                for name in model_names:
                    # Check for exact name, starts with, or latest tags matching llama3.2:3b
                    if name == target or name.startswith(target + ":") or (target == "llama3.2:3b" and (name == "llama3.2:latest" or name == "llama3.2" or name == "llama3.2:3b-instruct-fp16")):
                        has_model = True
                        break
                
                if not has_model:
                    # Provide exact command to pull the model as requested
                    raise Exception(f"Model '{target}' is not installed. Start by running: ollama pull llama3.2:3b")
        except httpx.ConnectError:
            raise Exception("Ollama is not running. Start Ollama and try again.")

    @staticmethod
    def _map_response_fields(data: Dict[str, Any]) -> Dict[str, Any]:
        """
        Ensures both user-specified format keys and backend-expected keys coexist.
        This provides a compatibility layer preventing breakage in existing features.
        """
        # 1. Normalize title / expense_name
        if "expense_name" in data and "title" not in data:
            data["title"] = data["expense_name"]
        elif "title" in data and "expense_name" not in data:
            data["expense_name"] = data["title"]
        if not data.get("title"):
            data["title"] = "Voice Expense"
            data["expense_name"] = "Voice Expense"

        # 2. Normalize amount / total_amount
        total_amount = 0.0
        if "amount" in data:
            try:
                total_amount = float(data["amount"])
            except (ValueError, TypeError):
                pass
        elif "total_amount" in data:
            try:
                total_amount = float(data["total_amount"])
            except (ValueError, TypeError):
                pass
        data["amount"] = total_amount
        data["total_amount"] = total_amount

        # 3. Normalize category
        category = data.get("category", "")
        if category:
            cat_lower = str(category).lower()
            if "accommodation" in cat_lower or "stay" in cat_lower or "room" in cat_lower or "hotel" in cat_lower:
                data["category"] = "Hotel"
            elif "food" in cat_lower or "meal" in cat_lower or "dinner" in cat_lower or "restaurant" in cat_lower:
                data["category"] = "Food"
            elif "transport" in cat_lower or "cab" in cat_lower or "taxi" in cat_lower or "uber" in cat_lower or "travel" in cat_lower:
                data["category"] = "Transportation"
            elif "fuel" in cat_lower or "petrol" in cat_lower or "gas" in cat_lower:
                data["category"] = "Fuel"
            elif "shop" in cat_lower:
                data["category"] = "Shopping"
            elif "activity" in cat_lower or "sight" in cat_lower:
                data["category"] = "Activities"
            elif "ticket" in cat_lower or "museum" in cat_lower:
                data["category"] = "Tickets"
            else:
                data["category"] = category.strip().capitalize()
        else:
            data["category"] = "Other"

        # 4. Normalize payers
        # Check if single "payer" is returned as a string
        if "payer" in data and not data.get("payers"):
            p_val = data["payer"]
            if isinstance(p_val, str):
                data["payers"] = [{"name": p_val, "amount": total_amount}]
            elif isinstance(p_val, list):
                data["payers"] = [{"name": name, "amount": total_amount / max(len(p_val), 1)} for name in p_val]
        
        # If payers is a list of strings
        if "payers" in data and isinstance(data["payers"], list):
            new_payers = []
            for item in data["payers"]:
                if isinstance(item, str):
                    new_payers.append({"name": item, "amount": total_amount / max(len(data["payers"]), 1)})
                elif isinstance(item, dict):
                    name = item.get("name") or item.get("payer") or ""
                    amt = item.get("amount") or item.get("total_amount")
                    try:
                        amt = float(amt) if amt is not None else (total_amount / max(len(data["payers"]), 1))
                    except Exception:
                        amt = total_amount / max(len(data["payers"]), 1)
                    if name:
                        new_payers.append({"name": name, "amount": amt})
            data["payers"] = new_payers
        else:
            data["payers"] = []

        # Maintain single "payer" compatibility for frontend field checks
        if data["payers"]:
            data["payer"] = data["payers"][0]["name"]
        else:
            data["payer"] = ""

        # 5. Normalize participants
        if "participants" in data and isinstance(data["participants"], list):
            new_participants = []
            for item in data["participants"]:
                if isinstance(item, str):
                    new_participants.append({"name": item, "amount": total_amount / max(len(data["participants"]), 1)})
                elif isinstance(item, dict):
                    name = item.get("name") or ""
                    amt = item.get("amount") or item.get("share")
                    try:
                        amt = float(amt) if amt is not None else (total_amount / max(len(data["participants"]), 1))
                    except Exception:
                        amt = total_amount / max(len(data["participants"]), 1)
                    if name:
                        new_participants.append({"name": name, "amount": amt})
            data["participants"] = new_participants
        else:
            data["participants"] = []

        # 6. Currency and split_type
        if "currency" not in data:
            data["currency"] = "INR"
        if "split_type" not in data:
            data["split_type"] = "Equal"
        else:
            st = str(data["split_type"]).lower()
            if "equal" in st:
                data["split_type"] = "Equal"
            elif "unequal" in st:
                data["split_type"] = "Unequal"

        return data

    @staticmethod
    async def call_ollama_api(prompt: str, system_instruction: Optional[str] = None, json_format: bool = False) -> str:
        """
        Low-level helper to make a REST call to the local Ollama API with detailed telemetry logging.
        """
        # Step 1: Verify Ollama is running and has the model pulled
        await OllamaService.verify_ollama_availability()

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

        start_time = time.time()
        timestamp = datetime.utcnow().isoformat()

        # Log Ollama Request
        print(f"[OLLAMA REQUEST] Timestamp={timestamp} | Model={settings.OLLAMA_MODEL} | URL={url} | SystemInstruction={system_instruction}")
        print(f"[OLLAMA REQUEST PROMPT]: {prompt[:500]}...")

        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                response = await client.post(url, json=payload, headers={"Content-Type": "application/json"})
                response.raise_for_status()
                data = response.json()
                text = data.get("response", "").strip()
                processing_time = time.time() - start_time

                # Log Ollama Response & Processing Time
                print(f"[OLLAMA RESPONSE SUCCESS] Status={response.status_code} | ProcessingTime={processing_time:.2f}s | Length={len(text)}")
                print(f"[OLLAMA RESPONSE CONTENT]: {text[:500]}...")

                if json_format:
                    # Log Validation
                    try:
                        # Strip markdown if present (defensive parse)
                        clean_text = text
                        if clean_text.startswith("```"):
                            lines = clean_text.splitlines()
                            if lines[0].startswith("```"):
                                lines = lines[1:]
                            if lines and lines[-1].startswith("```"):
                                lines = lines[:-1]
                            clean_text = "\n".join(lines).strip()
                        
                        json.loads(clean_text)
                        print("[OLLAMA VALIDATION SUCCESS] Response is valid JSON.")
                    except Exception as je:
                        print(f"[OLLAMA VALIDATION ERROR] Response is NOT valid JSON: {je}")
                        raise Exception(f"Ollama returned invalid JSON. Raw response: {text}")

                return text
        except Exception as e:
            processing_time = time.time() - start_time
            print(f"[OLLAMA ERROR] Model={settings.OLLAMA_MODEL} | ProcessingTime={processing_time:.2f}s | Error={e}")
            raise Exception(f"Ollama execution failed. Error: {str(e)}")

    @staticmethod
    async def chat_response(message: str, history: List[Dict], trip_context: Dict) -> str:
        """
        Generates chatbot assistant response using Llama 3.2 3B.
        """
        system_instruction = (
            "You are a helpful, professional, and friendly travel assistant chatbot for the 'AI Smart Trip Planner' application. "
            "Help the user answer questions, provide budget suggestions, and make recommendations. "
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

        return await OllamaService.call_ollama_api(prompt, system_instruction, json_format=False)

    @staticmethod
    async def parse_voice_transcript(transcript: str, member_names: List[str]) -> Dict[str, Any]:
        """
        Parses a spoken voice expense entry using Llama 3.2 3B and returns valid JSON.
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

        raw_response = await OllamaService.call_ollama_api(
            prompt=prompt,
            system_instruction=system_instruction,
            json_format=True
        )

        clean_response = raw_response.strip()
        if clean_response.startswith("```"):
            lines = clean_response.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].startswith("```"):
                lines = lines[:-1]
            clean_response = "\n".join(lines).strip()

        # Validate JSON format before parsing
        try:
            parsed = json.loads(clean_response)
        except Exception as je:
            print(f"[Ollama Parsing Error] Failed to parse JSON: {je}. Raw response: {raw_response}")
            raise Exception("Failed to parse structured JSON from Ollama.")

        return OllamaService._map_response_fields(parsed)

    @staticmethod
    async def parse_receipt_text(raw_text: str) -> Dict[str, Any]:
        """
        Structures OCR receipt raw text using Llama 3.2 3B.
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

        raw_response = await OllamaService.call_ollama_api(
            prompt=prompt,
            system_instruction=system_instruction,
            json_format=True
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

        parsed = json.loads(clean_response)
        
        # Add basic mappings for receipt compatibilities
        if "merchant_name" in parsed:
            parsed["expense_name"] = parsed["merchant_name"]
            parsed["title"] = parsed["merchant_name"]
        
        return OllamaService._map_response_fields(parsed)

    @staticmethod
    async def merge_ocr_and_voice(ocr_data: Dict[str, Any], voice_transcript: str, member_names: List[str]) -> Dict[str, Any]:
        """
        Merges parsed OCR details with parameters extracted from a voice note transcript using local Ollama.
        """
        await OllamaService.verify_ollama_availability()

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

        raw_response = await OllamaService.call_ollama_api(
            prompt=prompt,
            system_instruction=system_instruction,
            json_format=True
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

        parsed = json.loads(clean_response)
        return OllamaService._map_response_fields(parsed)

    @staticmethod
    async def get_ai_category(title: str) -> str:
        """
        Categorizes expense titles using Llama 3.2 3B.
        """
        prompt = f"""
        Classify this travel expense title: "{title}"
        
        Choose the best fit from these categories:
        - Hotel
        - Food
        - Transportation
        - Fuel
        - Shopping
        - Activities
        - Tickets
        - Medical
        - Emergency
        - Other

        Return ONLY the category name. No other text or punctuation.
        """
        category = await OllamaService.call_ollama_api(prompt=prompt)
        clean_category = category.strip().replace('"', '').replace("'", "")
        valid_categories = ["Hotel", "Food", "Transportation", "Fuel", "Shopping", "Activities", "Tickets", "Medical", "Emergency", "Other"]
        
        for vc in valid_categories:
            if vc.lower() in clean_category.lower():
                return vc
        return "Other"

    @staticmethod
    async def generate_expense_title(notes: str) -> str:
        """
        Generates short expense title using Llama 3.2 3B.
        """
        prompt = f"""
        Generate a concise, short title (2-4 words) for an expense with these notes: "{notes}".
        Return ONLY the generated title. No quotes or explanations.
        """
        title = await OllamaService.call_ollama_api(prompt=prompt)
        return title.strip().replace('"', '').replace("'", "")

    @staticmethod
    async def explain_settlements(settlements: Dict, trip_name: str) -> str:
        """
        Explains settlements/debts in human-friendly terms using Llama 3.2 3B.
        """
        prompt = f"""
        Analyze these trip settlements for the trip '{trip_name}':
        Net Balances: {json.dumps(settlements.get('balances', {}))}
        Suggested Transfers: {json.dumps(settlements.get('transactions', []))}

        Explain these transactions in friendly, simple, bullet-pointed sentences explaining who needs to pay whom and why, and summarize the overall balance.
        Keep the explanation engaging and concise.
        """
        return await OllamaService.call_ollama_api(prompt=prompt)

    @staticmethod
    async def generate_itinerary(trip_details: Dict, attractions: List[Dict], hotels: List[Dict], weather_forecast: Optional[Dict] = None) -> List[Dict]:
        """
        Generates day-wise itinerary in JSON format using Llama 3.2 3B (Fallback mechanism).
        """
        days = (trip_details["end_date"] - trip_details["start_date"]).days + 1
        attractions_summary = "\n".join([f"- {a['name']} ({a['category']}): {a.get('description', '')[:100]}" for a in attractions[:10]])
        hotels_summary = "\n".join([f"- {h['name']} at {h.get('address', '')}" for h in hotels[:5]])

        weather_summary = "No weather forecast available."
        if weather_forecast and "forecast" in weather_forecast:
            weather_summary = "\n".join([f"- {day.get('day', '')} ({day.get('short_date', '')}): Avg Temp {day.get('temp', 25)}°C, {day.get('description', 'clear')}" for day in weather_forecast["forecast"]])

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
        raw_response = await OllamaService.call_ollama_api(
            prompt=prompt,
            system_instruction="You are an expert travel planner. Output ONLY valid JSON matching the requested schema.",
            json_format=True
        )

        clean_response = raw_response.strip()
        if clean_response.startswith("```"):
            lines = clean_response.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].startswith("```"):
                lines = lines[:-1]
            clean_response = "\n".join(lines).strip()

        return json.loads(clean_response)
