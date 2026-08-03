import json
import time
import asyncio
from datetime import datetime
from collections import defaultdict
from typing import Dict, List, Optional, Any, Callable, Coroutine
from sqlalchemy.orm import Session
from fastapi import HTTPException

from backend.app.config import settings
from backend.app.services.gemini import GeminiService
from backend.app.services.ollama import OllamaService
from backend.app.services.ai_orchestrator import ai_orchestrator
from backend.app.models.models import AIResponse, DestinationCache

# Global locks and rate limit structures for AI services
ai_concurrency_locks = defaultdict(asyncio.Lock)
user_request_timestamps = defaultdict(float)

AI_THROTTLE_PERIOD = 2.0  # Limit same user to 1 AI request every 2 seconds

# Dictionary to track concurrent ongoing tasks
# Key: (trip_id, feature) -> Value: asyncio.Task
_active_tasks = {}

async def execute_ai_task(
    trip_id: str,
    feature: str,
    user_id: str,
    request_url: str,
    coro_func: Callable[[], Coroutine[Any, Any, Any]]
) -> Any:
    key = (trip_id, feature)
    timestamp = datetime.utcnow().isoformat()
    
    # 1. Deduplicate check
    if key in _active_tasks:
        print(f"[DEDUPLICATION] Timestamp={timestamp} | URL={request_url} | UserID={user_id} | TripID={trip_id} | Deduplicated=True | Throttled=False")
        try:
            return await _active_tasks[key]
        except Exception as e:
            raise e

    # 2. Throttle check (actual rate limiting, only for non-duplicate requests)
    now = time.time()
    last = user_request_timestamps[user_id]
    if now - last < AI_THROTTLE_PERIOD:
        print(f"[AIService Throttled] Timestamp={timestamp} | URL={request_url} | UserID={user_id} | TripID={trip_id} | Deduplicated=False | Throttled=True")
        raise HTTPException(
            status_code=429,
            detail="Throttled: Request already processing. Please wait a few seconds."
        )
    user_request_timestamps[user_id] = now

    # 3. Log normal non-deduplicated request
    print(f"[AIService Request] Timestamp={timestamp} | URL={request_url} | UserID={user_id} | TripID={trip_id} | Deduplicated=False | Throttled=False")

    # 4. Create and run task
    task = asyncio.create_task(coro_func())
    _active_tasks[key] = task
    try:
        return await task
    finally:
        _active_tasks.pop(key, None)

class AIService:
    @staticmethod
    def _log_response(db: Optional[Session], trip_id: str, prompt: str, response: str, model: str, feature: str):
        if not db:
            return
        try:
            log_entry = AIResponse(
                trip_id=trip_id,
                prompt=prompt,
                response=response,
                model_used=model,
                feature=feature
            )
            db.add(log_entry)
            db.commit()
        except Exception as e:
            print(f"[AIService] Auditing failed to log response: {e}")

    @staticmethod
    async def chat_response(message: str, history: List[Dict], trip_context: Dict, trip_id: str, user_id: str, db: Optional[Session] = None) -> str:
        async def run():
            prompt_desc = f"Chat message: {message}"
            try:
                messages = history + [{"role": "user", "content": message}]
                res = await ai_orchestrator.chat(messages, trip_context)
                AIService._log_response(db, trip_id, prompt_desc, res, ai_orchestrator.active_provider, "chatbot")
                return res
            except Exception as e:
                raise HTTPException(status_code=503, detail=f"AI Chatbot is currently unavailable: {str(e)}")

        request_url = f"/api/trips/{trip_id}/chat"
        return await execute_ai_task(trip_id, "chat", user_id, request_url, run)

    @staticmethod
    async def parse_voice_transcript(transcript: str, member_names: List[str], trip_id: str, user_id: str, db: Optional[Session] = None) -> Dict[str, Any]:
        async def run():
            prompt_desc = f"Parse voice: {transcript}"
            print(f"[AIService] Original transcript: '{transcript}'")
            print(f"[AIService] Preprocessed transcript (lowercase): '{transcript.strip().lower()}'")
            print(f"[AIService] Trip members: {member_names}")
            try:
                print("[AIService] Voice entry parsing primary: Ollama Llama 3.2 3B")
                res = await OllamaService.parse_voice_transcript(transcript, member_names)
                AIService._log_response(db, trip_id, prompt_desc, json.dumps(res), "llama3.2:3b", "voice")
                return res
            except Exception as e:
                print(f"[AIService] Ollama voice parsing failed: {e}. Falling back to Gemini...")
                try:
                    res = await GeminiService.parse_voice_transcript(transcript, member_names)
                    AIService._log_response(db, trip_id, prompt_desc, json.dumps(res), "gemini-2.0-flash", "voice")
                    return res
                except Exception as e_gemini:
                    print(f"[AIService] Gemini fallback voice parsing failed: {e_gemini}")
                    import traceback
                    tb = traceback.format_exc()
                    print(f"[AIService] Gemini Voice Parser Full Traceback:\n{tb}")
                    raise e_gemini

        request_url = "/api/voice-expense/parse"
        return await execute_ai_task(trip_id, "voice", user_id, request_url, run)

    @staticmethod
    def semantic_rule_parse_receipt(raw_text: str, ocr_blocks: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        """
        Extract key details from raw OCR text using semantic rules and pattern analysis.
        Filters out room numbers, GSTINs, phone numbers, invoice numbers, receipt IDs, and PIN codes.
        """
        import re
        from datetime import date
        print("[AIService] Executing local semantic receipt parser...")
        
        lines = [line.strip() for line in raw_text.split("\n") if line.strip()]
        reasons = {}
        confidences = {}
        
        # --- 1. MERCHANT NAME EXTRACTION ---
        merchant = ""
        reasons["merchant_name"] = "No valid merchant found"
        confidences["merchant_name"] = 0.3
        
        valid_ys = []
        if ocr_blocks:
            for b in ocr_blocks:
                box = b.get("box")
                if box and len(box) == 4:
                    valid_ys.extend([pt[1] for pt in box])
                    
        if valid_ys:
            min_y = min(valid_ys)
            max_y = max(valid_ys)
            doc_height = max_y - min_y
            top_20_limit = min_y + 0.20 * doc_height
        else:
            min_y = 0
            max_y = 100
            doc_height = 100
            top_20_limit = 20
            
        # Process blocks
        candidates = []
        if ocr_blocks:
            # Pre-filter candidate blocks
            raw_candidates = []
            for idx, b in enumerate(ocr_blocks):
                text = b.get("text", "").strip()
                if not text or len(text) <= 2:
                    continue
                    
                # Exclude address keywords
                if re.search(r'(?i)\b(?:street|st|road|rd|drive|dr|avenue|ave|lane|ln|city|state|zip|pin|gstin|gst|phone|tel|email|web|http|www|flat|plot|shop|floor|near|opposite|opp|behind|beside|goa|mumbai|delhi|bangalore|pune|hyderabad|chennai|kolkata|india)\b', text):
                    continue
                    
                # Exclude phone/mostly numbers
                digits = sum(c.isdigit() for c in text)
                if (digits / len(text)) > 0.3:
                    continue
                    
                # Exclude invoice headers
                if re.search(r'(?i)\b(receipt|invoice|bill|tax invoice|cash bill|guest folio|folio)\b', text):
                    continue
                    
                box = b.get("box")
                if box and len(box) == 4 and doc_height > 0:
                    y_val = sum(pt[1] for pt in box) / 4.0
                else:
                    y_val = min_y + (idx / len(ocr_blocks)) * doc_height
                    
                def get_case_format(t):
                    if t.isupper():
                        return "upper"
                    words = re.findall(r'\b[a-zA-Z]+\b', t)
                    if words and all(w[0].isupper() for w in words if w.lower() not in ["and", "or", "of", "at", "its", "the"]):
                        return "title"
                    return "other"
                    
                raw_candidates.append({
                    "text": text,
                    "y": y_val,
                    "box": box,
                    "case": get_case_format(text)
                })
                
            # Sort raw candidates by Y-coordinate
            raw_candidates.sort(key=lambda x: x["y"])
            
            # Merge spatially close & aligned blocks
            merged_candidates = []
            skip_indices = set()
            for i in range(len(raw_candidates)):
                if i in skip_indices:
                    continue
                
                curr = raw_candidates[i]
                merged_text = curr["text"]
                merged_box = curr["box"]
                
                # Look ahead to see if we can merge next blocks
                for j in range(i + 1, len(raw_candidates)):
                    if j in skip_indices:
                        continue
                    nxt = raw_candidates[j]
                    
                    # Check spatial alignment
                    if curr["box"] and nxt["box"]:
                        # X overlap check
                        curr_x_min = min(pt[0] for pt in curr["box"])
                        curr_x_max = max(pt[0] for pt in curr["box"])
                        nxt_x_min = min(pt[0] for pt in nxt["box"])
                        nxt_x_max = max(pt[0] for pt in nxt["box"])
                        
                        overlap_width = min(curr_x_max, nxt_x_max) - max(curr_x_min, nxt_x_min)
                        curr_w = curr_x_max - curr_x_min
                        nxt_w = nxt_x_max - nxt_x_min
                        min_w = min(curr_w, nxt_w)
                        
                        overlap_ratio = overlap_width / min_w if min_w > 0 else 0
                        
                        # Vertical gap check
                        curr_y_max = max(pt[1] for pt in curr["box"])
                        nxt_y_min = min(pt[1] for pt in nxt["box"])
                        vertical_gap = nxt_y_min - curr_y_max
                        
                        # Merge if overlap ratio is significant and vertical gap is small
                        # Also check if case formats are compatible (both upper, or both title)
                        if overlap_ratio > 0.4 and vertical_gap < 0.05 * doc_height and curr["case"] == nxt["case"] and curr["case"] in ["upper", "title"]:
                            merged_text += " " + nxt["text"]
                            skip_indices.add(j)
                            # update current's bottom y for next checks
                            curr = nxt
                    else:
                        # Non-spatial fallback
                        pass
                
                words = re.findall(r'\b[a-zA-Z]+\b', merged_text)
                title_or_caps_count = sum(1 for w in words if w.istitle() or w.isupper())
                has_2_plus = title_or_caps_count >= 2
                
                in_top_20 = curr["y"] <= top_20_limit
                
                merged_candidates.append({
                    "text": merged_text,
                    "in_top_20": in_top_20,
                    "has_2_plus_title_caps": has_2_plus,
                    "len": len(merged_text)
                })
                
            # Rank merged candidates
            if merged_candidates:
                # Sort by top_20 preference, has_2_plus preference, and length descending
                merged_candidates.sort(key=lambda x: (x["in_top_20"], x["has_2_plus_title_caps"], x["len"]), reverse=True)
                best = merged_candidates[0]
                
                merchant = best["text"]
                if merchant.isupper():
                    merchant = merchant.title()
                reasons["merchant_name"] = f"Extracted candidate: '{merchant}' (in_top_20={best['in_top_20']}, has_2_plus={best['has_2_plus_title_caps']})"
                confidences["merchant_name"] = 0.95 if best["in_top_20"] and best["has_2_plus_title_caps"] else 0.70
            else:
                # Fallback to lines[:3] logic if no blocks matched
                candidates = []
                for line in lines[:3]:
                    if re.search(r'(?i)\b(?:street|st|road|rd|drive|dr|avenue|ave|lane|ln|city|state|zip|pin|gstin|gst|phone|tel|email|web|http|www|flat|plot|shop|floor|near|opposite|opp|behind|beside|goa|mumbai|delhi|bangalore|pune|hyderabad|chennai|kolkata|india)\b', line):
                        continue
                    digits = sum(c.isdigit() for c in line)
                    if len(line) > 0 and (digits / len(line)) > 0.3:
                        continue
                    if len(line.strip()) <= 2:
                        continue
                    candidates.append(line.strip())
                if candidates:
                    first_cand = candidates[0]
                    first_cand_clean = re.sub(r'(?i)\b(receipt|invoice|bill|tax invoice|cash bill|guest folio|folio)\b', '', first_cand).strip()
                    merchant = first_cand_clean if first_cand_clean else first_cand
                    if merchant.isupper():
                        merchant = merchant.title()
                    reasons["merchant_name"] = f"Detected from header line fallback: '{merchant}'"
                    confidences["merchant_name"] = 0.8
        else:
            # Fallback to lines[:3] logic if no blocks available
            candidates = []
            for line in lines[:3]:
                if re.search(r'(?i)\b(?:street|st|road|rd|drive|dr|avenue|ave|lane|ln|city|state|zip|pin|gstin|gst|phone|tel|email|web|http|www|flat|plot|shop|floor|near|opposite|opp|behind|beside|goa|mumbai|delhi|bangalore|pune|hyderabad|chennai|kolkata|india)\b', line):
                    continue
                digits = sum(c.isdigit() for c in line)
                if len(line) > 0 and (digits / len(line)) > 0.3:
                    continue
                if len(line.strip()) <= 2:
                    continue
                candidates.append(line.strip())
            if candidates:
                first_cand = candidates[0]
                first_cand_clean = re.sub(r'(?i)\b(receipt|invoice|bill|tax invoice|cash bill|guest folio|folio)\b', '', first_cand).strip()
                merchant = first_cand_clean if first_cand_clean else first_cand
                if merchant.isupper():
                    merchant = merchant.title()
                reasons["merchant_name"] = f"Detected from header line fallback: '{merchant}'"
                confidences["merchant_name"] = 0.8

        # --- 2. INVOICE NUMBER / RECEIPT ID EXTRACTION ---
        invoice_num = None
        inv_match = re.search(r'(?i)(?:invoice|inv|bill|receipt|receipt\s*id|receipt\s*#|folio)(?:\s*no|\s*#)?\s*[:\-]?\s*([a-zA-Z0-9\-]+)', raw_text)
        if inv_match:
            invoice_num = inv_match.group(1)
            reasons["invoice_number"] = f"Matched invoice/receipt pattern: '{invoice_num}'"
            confidences["invoice_number"] = 0.9
        else:
            reasons["invoice_number"] = "Invoice pattern not matched"
            confidences["invoice_number"] = 0.5
            
        # --- 3. DATE EXTRACTION ---
        dt_str = str(date.today())
        date_match = re.search(r'\b(\d{4}[-/.]\d{2}[-/.]\d{2})\b', raw_text)
        if date_match:
            dt_str = date_match.group(1).replace("/", "-").replace(".", "-")
            reasons["date"] = f"Extracted YYYY-MM-DD pattern: {dt_str}"
            confidences["date"] = 0.95
        else:
            date_match2 = re.search(r'\b(\d{2}[-/.]\d{2}[-/.]\d{4})\b', raw_text)
            if date_match2:
                parts = date_match2.group(1).replace("/", "-").replace(".", "-").split("-")
                dt_str = f"{parts[2]}-{parts[1]}-{parts[0]}"
                reasons["date"] = f"Extracted DD-MM-YYYY pattern and converted: {dt_str}"
                confidences["date"] = 0.90
            else:
                reasons["date"] = f"Defaulted to today's date: {dt_str}"
                confidences["date"] = 0.5
                
        # --- 4. TIME EXTRACTION ---
        time_str = None
        time_match = re.search(r'\b(\d{2}[:\.]\d{2}(?:[:\.]\d{2})?)\b', raw_text)
        if time_match:
            time_str = time_match.group(1).replace(".", ":")
            reasons["time"] = f"Extracted time pattern: {time_str}"
            confidences["time"] = 0.9
        else:
            reasons["time"] = "Time pattern not matched"
            confidences["time"] = 0.5

        # --- 5. AMOUNT EXTRACTION ---
        amount_val = None
        reasons["amount"] = "No matching amount found"
        confidences["amount"] = 0.3
        
        keywords = ["Total Amount Due", "Grand Total", "Amount Payable", "Net Payable", "Total"]
        exclusions = ["Transaction ID", "Invoice No", "Card No", "Phone", "Room No", "Booking ID", "Reference"]
        
        for kw in keywords:
            matching_indices = []
            for idx, line in enumerate(lines):
                line_lower = line.lower()
                kw_lower = kw.lower()
                
                # To prevent matching "subtotal" when searching for "Total", check boundary/prefix
                if kw_lower == "total" and "subtotal" in line_lower:
                    continue
                    
                if kw_lower in line_lower:
                    # Check exclusions
                    if any(excl.lower() in line_lower for excl in exclusions):
                        continue
                    matching_indices.append(idx)
                    
            # Process matching lines bottom-up (final Total, not subtotal)
            for idx in reversed(matching_indices):
                line = lines[idx]
                kw_lower = kw.lower()
                kw_pos = line.lower().find(kw_lower)
                text_after = line[kw_pos + len(kw):]
                
                # Try to find currency value after keyword on same line
                match = re.search(r'(?i)(?:₹|Rs\.?|INR|\$|\{)?\s*([\d,]+\.\d{2})\b', text_after)
                if not match:
                    match = re.search(r'(?i)(?:₹|Rs\.?|INR|\$|\{)?\s*([\d,]+\.\d{2})\b', line)
                    
                if match:
                    val_str = match.group(1)
                    clean_val_str = val_str.replace(",", "")
                    try:
                        amount_val = float(clean_val_str)
                        reasons["amount"] = f"Matched keyword '{kw}' on line: '{line}' -> Selected ₹{amount_val}"
                        confidences["amount"] = 0.95
                        break
                    except ValueError:
                        pass
                        
                # Or on the next line if the number is on its own line
                if idx + 1 < len(lines):
                    next_line = lines[idx + 1]
                    if not any(excl.lower() in next_line.lower() for excl in exclusions):
                        next_match = re.search(r'^(?:₹|Rs\.?|INR|\$|\{)?\s*([\d,]+\.\d{2})\s*$', next_line.strip())
                        if next_match:
                            val_str = next_match.group(1)
                            clean_val_str = val_str.replace(",", "")
                            try:
                                amount_val = float(clean_val_str)
                                reasons["amount"] = f"Matched keyword '{kw}' and value on next line: '{next_line}' -> Selected ₹{amount_val}"
                                confidences["amount"] = 0.95
                                break
                            except ValueError:
                                pass
            if amount_val is not None:
                break
        
        # --- 6. TAX EXTRACTION ---
        tax_val = 0.0
        tax_match = re.search(r'(?i)(?:tax|gst|vat|cgst|sgst)\s*[:\-]?\s*(?:\$?|INR|₹)?\s*(\d+(?:\.\d{2})?)', raw_text)
        if tax_match:
            try:
                tax_val = float(tax_match.group(1))
            except Exception:
                pass
                
        # --- 7. LINE ITEMS EXTRACTION ---
        items = []
        for line in lines:
            if any(w in line.lower() for w in ["total", "invoice", "date", "time", "method", "thank"]):
                continue
            item_match = re.search(r'([a-zA-Z\s]+)\s*[:\-]\s*(\d+(?:\.\d{2})?)', line)
            if item_match:
                items.append({
                    "name": item_match.group(1).strip(),
                    "amount": float(item_match.group(2))
                })
                
        if not items and amount_val is not None and amount_val > 0:
            items.append({
                "name": "General Expense",
                "amount": amount_val
            })
            
        # --- 8. CATEGORY EXTRACTION ---
        category = "Other"
        text_lower = raw_text.lower()
        if any(w in text_lower for w in ["hotel", "room", "accommodation", "stay", "resort", "airbnb"]):
            category = "Accommodation"
        elif any(w in text_lower for w in ["food", "restaurant", "cafe", "meal", "dinner", "lunch"]):
            category = "Food"
        elif any(w in text_lower for w in ["cab", "taxi", "uber", "flight", "train", "ticket"]):
            category = "Transportation"
        elif any(w in text_lower for w in ["petrol", "diesel", "fuel", "gas", "shell", "hpcl"]):
            category = "Fuel"
        elif any(w in text_lower for w in ["shopping", "retail", "mart", "store", "mall"]):
            category = "Shopping"
            
        # --- 9. PAYMENT METHOD ---
        payment_method = "Cash"
        if "upi" in text_lower:
            payment_method = "UPI"
        elif any(w in text_lower for w in ["card", "visa", "mastercard", "credit"]):
            payment_method = "Card"
            
        return {
            "merchant_name": merchant,
            "invoice_number": invoice_num,
            "date": dt_str,
            "time": time_str,
            "amount": amount_val,
            "currency": "INR",
            "tax": tax_val,
            "items": items,
            "payment_method": payment_method,
            "category": category,
            "payer_name": None,
            "participants": [],
            "split_type": "Equal",
            "confidence_scores": confidences,
            "selection_reasons": reasons
        }

    @staticmethod
    def fallback_python_merger(ocr_data: Dict[str, Any], voice_transcript: str, member_names: List[str]) -> Dict[str, Any]:
        """
        A python-based rule merger to extract split type, payer, and participants from a voice note transcript
        when LLMs are rate-limited or offline.
        """
        import re
        print("[AIService] Running fallback python rule-based voice note merger...")
        
        merged = dict(ocr_data)
        transcript_lower = voice_transcript.lower()
        
        # 1. Find payer name matching member_names
        payer_found = None
        for name in member_names:
            if re.search(rf'\b{re.escape(name.lower())}\b', transcript_lower) and any(w in transcript_lower for w in ["paid", "bought", "spent", "gave"]):
                payer_found = name
                break
                
        if not payer_found:
            for name in member_names:
                if re.search(rf'\b{re.escape(name.lower())}\b', transcript_lower):
                    payer_found = name
                    break
                    
        if payer_found:
            merged["payer_name"] = payer_found
            print(f"[AIService Rule Merger] Resolved payer: {payer_found}")
            
        # 2. Find split type
        split_type = "Equal"
        if "percent" in transcript_lower or "%" in transcript_lower:
            split_type = "Percentage"
        elif any(w in transcript_lower for w in ["exact", "custom", "shares", "unequally"]):
            split_type = "Custom"
        merged["split_type"] = split_type
        print(f"[AIService Rule Merger] Resolved split type: {split_type}")
        
        # 3. Find participants matching member_names
        matched_participants = []
        for name in member_names:
            if re.search(rf'\b{re.escape(name.lower())}\b', transcript_lower):
                matched_participants.append(name)
                
        if not matched_participants:
            matched_participants = list(member_names)
            
        merged["participants"] = matched_participants
        print(f"[AIService Rule Merger] Resolved participants: {matched_participants}")
        
        return merged

    @staticmethod
    async def parse_receipt_text(
        raw_text: str,
        trip_id: str,
        user_id: str,
        db: Optional[Session] = None,
        file_bytes: Optional[bytes] = None,
        filename: Optional[str] = None,
        avg_confidence: float = 1.0,
        ocr_blocks: Optional[List[Dict[str, Any]]] = None
    ) -> Dict[str, Any]:
        async def run():
            prompt_desc = f"Structure receipt text: {raw_text[:200]}"
            import re
            
            gemini_raw_extracted = None
            gemini_json_extracted = {}
            
            # Hybrid OCR trigger: Only run Gemini Vision if local OCR confidence is under 80%
            trigger_gemini_vision = avg_confidence < 0.8
            
            if trigger_gemini_vision and file_bytes and filename:
                try:
                    print(f"[AIService] Local OCR confidence {avg_confidence:.2%} < 80%. Running Hybrid OCR Gemini Vision merge...")
                    from backend.app.services.gemini import GeminiService
                    import os
                    ext = os.path.splitext(filename)[1].lower()
                    mime_type = "image/jpeg"
                    if ext == ".png":
                        mime_type = "image/png"
                    elif ext == ".pdf":
                        mime_type = "application/pdf"
                    elif ext == ".webp":
                        mime_type = "image/webp"

                    vision_prompt = (
                        "Analyze the attached receipt image and extract the following fields as a valid JSON object matching this schema:\n"
                        "{\n"
                        "  \"merchant_name\": \"Name of the restaurant, hotel, shop or vendor (detect from visual logo/header text, not street/address lines)\",\n"
                        "  \"invoice_number\": \"Invoice or bill number if found, else null\",\n"
                        "  \"date\": \"YYYY-MM-DD format, default to null if not found\",\n"
                        "  \"time\": \"HH:MM or HH:MM:SS format if found, else null\",\n"
                        "  \"amount\": grand total amount as a float (numeric value, excluding GST if GST is separate, or inclusive of tax if it is the final grand total paid. Make sure to capture the exact Grand Total, e.g. 7504.0)\",\n"
                        "  \"currency\": \"INR\",\n"
                        "  \"tax\": tax amount as a float (numeric or null if not found),\n"
                        "  \"category\": \"Accommodation, Food, Transportation, Fuel, Shopping, or Other\",\n"
                        "  \"payment_method\": \"Cash, Card, UPI, etc.\",\n"
                        "  \"items\": [\n"
                        "    {\"name\": \"Item description\", \"amount\": item amount as float}\n"
                        "  ]\n"
                        "}\n"
                        "Output ONLY valid raw JSON without any markdown blocks or explanations."
                    )
                    
                    import base64
                    file_b64 = base64.b64encode(file_bytes).decode("utf-8")
                    
                    gemini_raw_extracted = await GeminiService.call_gemini_multimodal_api(
                        prompt=vision_prompt,
                        file_b64=file_b64,
                        mime_type=mime_type,
                        feature_name="ReceiptVisionExtractor"
                    )
                    
                    clean_res = gemini_raw_extracted.strip()
                    if clean_res.startswith("```"):
                        clean_res = re.sub(r'^```(?:json)?\s*|\s*```$', '', clean_res)
                    
                    gemini_json_extracted = json.loads(clean_res)
                    print(f"[AIService] Gemini Vision successfully parsed JSON: {gemini_json_extracted}")
                except Exception as e_vision:
                    print(f"[AIService] Direct Gemini Vision parsing failed: {e_vision}. Proceeding with local semantic rules only.")
                    
            # 2. Run local semantic rules on raw OCR text
            local_extracted = AIService.semantic_rule_parse_receipt(raw_text, ocr_blocks=ocr_blocks)
            
            # 3. Merge Gemini Vision with Local OCR Results (Requirement 9)
            merged = dict(local_extracted)
            
            reasons = dict(local_extracted.get("selection_reasons", {}))
            conf_scores = dict(local_extracted.get("confidence_scores", {}))
            
            # A. Merge Merchant Name
            gemini_merchant = gemini_json_extracted.get("merchant_name")
            local_merchant = local_extracted.get("merchant_name")
            
            if gemini_merchant and gemini_merchant != "Unknown Merchant":
                merged["merchant_name"] = gemini_merchant
                reasons["merchant_name"] = f"Detected from Gemini Vision visual header/logo: '{gemini_merchant}' (Local OCR: '{local_merchant}')"
                conf_scores["merchant_name"] = 0.98
            else:
                merged["merchant_name"] = local_merchant
                reasons["merchant_name"] = f"Detected from local OCR header: '{local_merchant}' (Gemini Vision logo not found)"
                conf_scores["merchant_name"] = 0.8
                
            # B. Merge Amount
            gemini_amount = gemini_json_extracted.get("amount")
            local_amount = local_extracted.get("amount")
            
            if gemini_amount is not None:
                try:
                    gemini_amount = float(gemini_amount)
                    if local_amount == gemini_amount:
                        merged["amount"] = local_amount
                        reasons["amount"] = f"Successfully matched between local semantic rules and Gemini Vision: ₹{local_amount}"
                        conf_scores["amount"] = 0.99
                    elif local_amount > 0 and abs(local_amount - gemini_amount) < 0.01:
                        merged["amount"] = local_amount
                        reasons["amount"] = f"Matched (with rounding) between local semantic rules and Gemini Vision: ₹{local_amount}"
                        conf_scores["amount"] = 0.99
                    else:
                        if conf_scores.get("amount", 0) >= 0.9:
                            merged["amount"] = local_amount
                            reasons["amount"] = f"Selected local semantic rule amount ₹{local_amount} (matched 'Grand Total' near ₹{local_amount}, Gemini got ₹{gemini_amount})"
                            conf_scores["amount"] = 0.95
                        else:
                            merged["amount"] = gemini_amount
                            reasons["amount"] = f"Selected Gemini Vision visual amount ₹{gemini_amount} (Local semantic rules extracted ₹{local_amount})"
                            conf_scores["amount"] = 0.92
                except (ValueError, TypeError):
                    pass
            else:
                reasons["amount"] = f"Selected from local semantic rules (matched keyword next to ₹{local_amount})"
                conf_scores["amount"] = 0.85
                
            # C. Merge Other Fields
            for field in ["invoice_number", "date", "time", "currency", "tax", "category", "payment_method", "items"]:
                g_val = gemini_json_extracted.get(field)
                if g_val:
                    merged[field] = g_val
                    
            # D. Validation Check before showing preview (amount > 1,000,000 or amount matches invoice number)
            is_suspicious = False
            suspicious_message = None
            amount_val = merged.get("amount", 0.0) or 0.0
            invoice_number = merged.get("invoice_number")
            
            if amount_val > 1000000.0:
                is_suspicious = True
                suspicious_message = "Detected amount appears incorrect. Please review."
                
            if invoice_number:
                # Normalize values by extracting all alphanumeric characters
                inv_clean = re.sub(r'[^a-zA-Z0-9]', '', str(invoice_number)).lower()
                amount_clean = str(int(amount_val))
                if amount_clean and (amount_clean == inv_clean or amount_clean in inv_clean):
                    is_suspicious = True
                    suspicious_message = "Detected amount appears incorrect. Please review."
                    
            merged["is_suspicious"] = is_suspicious
            merged["suspicious_message"] = suspicious_message
            
            merged["gemini_raw_text"] = gemini_raw_extracted
            merged["parsed_json"] = merged.copy()
            merged["confidence_scores"] = conf_scores
            merged["selection_reasons"] = reasons
            
            # Save to Database Audit Log
            try:
                AIService._log_response(db, trip_id, prompt_desc, json.dumps(merged), "GeminiVision + Local Rules", "ocr_vision_merge")
            except Exception as e_log:
                print(f"[AIService] Failed to log audit record: {e_log}")
            
            return merged

        request_url = f"/api/trips/{trip_id}/expenses/scan-receipt"
        return await execute_ai_task(trip_id, "ocr", user_id, request_url, run)

    @staticmethod
    async def merge_ocr_and_voice(ocr_data: Dict[str, Any], voice_transcript: str, member_names: List[str], trip_id: str, user_id: str, db: Optional[Session] = None) -> Dict[str, Any]:
        async def run():
            prompt_desc = f"Merge OCR and voice transcript: {voice_transcript[:100]}"
            res = None
            try:
                print("[AIService] OCR-Voice Merger primary: Ollama Llama 3.2 3B")
                res = await OllamaService.merge_ocr_and_voice(ocr_data, voice_transcript, member_names)
                AIService._log_response(db, trip_id, prompt_desc, json.dumps(res), "llama3.2:3b", "ocr_voice_merge")
            except Exception as e:
                print(f"[AIService] Ollama OCR-Voice Merger failed: {e}. Falling back to Gemini...")
                try:
                    res = await GeminiService.merge_ocr_and_voice(ocr_data, voice_transcript, member_names)
                    AIService._log_response(db, trip_id, prompt_desc, json.dumps(res), "gemini-2.0-flash", "ocr_voice_merge")
                except Exception as e_gemini:
                    print(f"[AIService] Gemini OCR-Voice Merger failed: {e_gemini}. Falling back to Python Merger.")
                    try:
                        res = AIService.fallback_python_merger(ocr_data, voice_transcript, member_names)
                        AIService._log_response(db, trip_id, prompt_desc, json.dumps(res), "python_merger", "ocr_voice_merge")
                    except Exception as e_merge:
                        print(f"[AIService] Python merger fallback failed: {e_merge}")
                        raise e_gemini
            
            # Preserve original OCR debug fields
            if res and isinstance(res, dict):
                res["ocr_blocks"] = ocr_data.get("ocr_blocks")
                res["gemini_raw_text"] = ocr_data.get("gemini_raw_text")
                res["confidence_scores"] = ocr_data.get("confidence_scores")
                res["selection_reasons"] = ocr_data.get("selection_reasons")
                res["parsed_json"] = ocr_data.get("parsed_json")
                res["is_suspicious"] = ocr_data.get("is_suspicious")
                res["suspicious_message"] = ocr_data.get("suspicious_message")
                res["uploaded_image_base64"] = ocr_data.get("uploaded_image_base64")
                res["enhanced_image_base64"] = ocr_data.get("enhanced_image_base64")
            return res

        request_url = f"/api/trips/{trip_id}/expenses/ocr-voice-merge"
        return await execute_ai_task(trip_id, "ocr", user_id, request_url, run)

    @staticmethod
    async def get_ai_category(title: str, trip_id: str, user_id: str, db: Optional[Session] = None) -> str:
        # Internal categorizations are quick utility lookups and don't need throttling or locking
        try:
            return await OllamaService.get_ai_category(title)
        except Exception:
            return "Other"

    @staticmethod
    async def generate_expense_title(notes: str, trip_id: str, user_id: str, db: Optional[Session] = None) -> str:
        # Internal title generation utility
        try:
            return await OllamaService.generate_expense_title(notes)
        except Exception:
            return "Expense"

    @staticmethod
    async def explain_settlements(settlements: Dict, trip_name: str, trip_id: str, user_id: str, db: Optional[Session] = None) -> str:
        async def run():
            prompt_desc = f"Explain settlements for trip: {trip_name}"
            try:
                res = await ai_orchestrator.explain_expenses(settlements, trip_name)
                AIService._log_response(db, trip_id, prompt_desc, res, ai_orchestrator.active_provider, "settlement")
                return res
            except Exception as e:
                raise HTTPException(status_code=503, detail=f"Settlement explanation is currently unavailable: {str(e)}")

        request_url = f"/api/trips/{trip_id}/settlements/explain"
        return await execute_ai_task(trip_id, "settlement", user_id, request_url, run)

    @staticmethod
    async def generate_itinerary(
        trip_details: Dict,
        attractions: List[Dict],
        hotels: List[Dict],
        weather_forecast: Optional[Dict],
        trip_id: str,
        user_id: str,
        db: Session,
        force_fresh: bool = False
    ) -> Any:
        """
        Production-ready itinerary generation.
        Checks DestinationCache first. Uses AIOrchestrator (Ollama -> Groq -> Gemini).
        """
        # 1. Check if a task is already generating this itinerary (prevent duplicate runs/requests)
        if (trip_id, "itinerary:True") in _active_tasks or (trip_id, "itinerary:False") in _active_tasks:
            print(f"[AIService] Itinerary generation already in progress for trip {trip_id}. Returning status.")
            return {"status": "generating"}

        # 2. Caching Check (if not forced fresh)
        if not force_fresh:
            cache = db.query(DestinationCache).filter(
                DestinationCache.trip_id == trip_id, 
                DestinationCache.cache_type == "itinerary"
            ).first()
            if cache:
                print(f"[AIService] Serving cached itinerary for trip {trip_id}")
                return cache.data

        async def run():
            prompt_desc = f"Generate itinerary for {trip_details['destination']}"

            try:
                res = await ai_orchestrator.generate_itinerary(trip_details, attractions, hotels, weather_forecast)
                
                # Save to cache
                cache = db.query(DestinationCache).filter(
                    DestinationCache.trip_id == trip_id, 
                    DestinationCache.cache_type == "itinerary"
                ).first()
                if cache:
                    cache.data = res
                    cache.updated_at = datetime.utcnow()
                else:
                    cache = DestinationCache(
                        trip_id=trip_id,
                        cache_type="itinerary",
                        data=res
                    )
                    db.add(cache)
                db.commit()

                AIService._log_response(db, trip_id, prompt_desc, json.dumps(res), ai_orchestrator.active_provider, "itinerary")
                return res
            except Exception as e:
                print(f"[AIService] AI itinerary generation failed: {e}. Checking for database cache fallback...")
                
                # Graceful Caching Fallback on Failure
                cache = db.query(DestinationCache).filter(
                    DestinationCache.trip_id == trip_id, 
                    DestinationCache.cache_type == "itinerary"
                ).first()
                if cache:
                    print(f"[AIService] Returning last cached itinerary for trip {trip_id}")
                    return cache.data
                
                raise HTTPException(
                    status_code=503, 
                    detail=f"Itinerary generation is currently unavailable: {str(e)}"
                )

        request_url = f"/api/trips/{trip_id}/itinerary"
        feature = f"itinerary:{force_fresh}"
        return await execute_ai_task(trip_id, feature, user_id, request_url, run)
