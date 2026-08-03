import os
import json
import base64
import tempfile
from typing import List, Dict, Any, Optional
from datetime import date, timedelta
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.services.ocr_service import OCRService
from backend.app.services.whisper_service import WhisperService
from backend.app.services.ai_service import AIService
from backend.app.models.models import Expense, VoiceLog

class ExpenseService:
    @staticmethod
    async def process_receipt_scan(db: Session, trip_id: str, file_bytes: bytes, filename: str, user_id: str, voice_transcript: Optional[str] = None) -> Dict[str, Any]:
        """
        Processes a receipt image/document file using unified OCRService and AIService layers.
        Optionally merges details with an associated voice note transcript.
        """
        # 1. Extract raw text via PaddleOCR/EasyOCR/GeminiVision
        ocr_res = await OCRService.process_receipt(db, trip_id, file_bytes, filename)
        raw_text = ocr_res["raw_text"]
        engine_used = ocr_res["engine"]
        avg_confidence = ocr_res.get("avg_confidence", 1.0)
        enhanced_image_base64 = ocr_res.get("enhanced_image_base64")

        # 2. Parse raw text into structured JSON via Llama/Gemini
        parsed_data = await AIService.parse_receipt_text(
            raw_text=raw_text,
            trip_id=trip_id,
            user_id=user_id,
            db=db,
            file_bytes=file_bytes,
            filename=filename,
            avg_confidence=avg_confidence,
            ocr_blocks=ocr_res.get("blocks", [])
        )
        parsed_data["engine"] = engine_used
        parsed_data["raw_ocr_text"] = raw_text
        parsed_data["ocr_blocks"] = ocr_res.get("blocks", [])
        parsed_data["enhanced_image_base64"] = enhanced_image_base64
        
        # 3. Optionally merge with voice note
        if voice_transcript:
            print(f"[ExpenseService] Merging OCR results with voice transcript: '{voice_transcript}'")
            from backend.app.models.models import Member
            members = db.query(Member).filter(Member.trip_id == trip_id).all()
            member_names = [m.name for m in members]
            
            merged_data = await AIService.merge_ocr_and_voice(
                ocr_data=parsed_data,
                voice_transcript=voice_transcript,
                member_names=member_names,
                trip_id=trip_id,
                user_id=user_id,
                db=db
            )
            # Keep engine details
            merged_data["engine"] = f"{engine_used} + Voice Merged"
            merged_data["raw_ocr_text"] = raw_text
            return merged_data
            
        return parsed_data

    @staticmethod
    async def transcribe_voice_audio(db: Session, trip_id: str, file_bytes: bytes, filename: str) -> str:
        """
        Transcribes spoken expense audio using local Whisper.
        If Whisper fails or is offline, raises an exception and logs the failure.
        """
        transcription = None
        engine_used = None

        # Write to temporary file for Whisper
        suffix = os.path.splitext(filename)[1] or ".webm"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            temp_file.write(file_bytes)
            temp_file_path = temp_file.name

        try:
            print("[ExpenseService] Trying local Whisper transcription...")
            transcription = WhisperService.transcribe_audio(temp_file_path)
            engine_used = "Whisper Local"
        except Exception as e_whisper:
            print(f"[ExpenseService] Local Whisper transcription failed: {e_whisper}")
            engine_used = "None"
            transcription = f"ERROR: Whisper transcription failed. {str(e_whisper)}"

        # Cleanup temp file
        try:
            os.unlink(temp_file_path)
        except Exception as e_cleanup:
            print(f"Failed to delete temp file: {e_cleanup}")

        # Log details to VoiceLog table
        try:
            log_entry = VoiceLog(
                trip_id=trip_id,
                file_path=filename,
                transcript=transcription,
                ai_response={"engine": engine_used}
            )
            db.add(log_entry)
            db.commit()
            print(f"[ExpenseService] Voice recording logged. ID: {log_entry.id}")
        except Exception as e_log:
            print(f"[ExpenseService] Logging voice entry failed: {e_log}")

        if "ERROR:" in transcription:
            raise Exception(transcription)

        return transcription

    @staticmethod
    async def parse_voice_transcript(db: Session, trip_id: str, transcript: str, member_names: List[str], user_id: str) -> Dict[str, Any]:
        """
        Parses a spoken voice expense transcript.
        Tries regex extraction first, then falls back to AIService (Llama/Gemini).
        Performs validation checks and logs execution parameters into VoiceLog.
        """
        import re
        text = transcript.strip().lower()
        
        # 1. Regex Extraction Attempt
        regex_result = None
        try:
            print("[ExpenseService] Trying Regex Voice Parser...")
            # Extract all numbers
            numbers = [float(x) for x in re.findall(r'\b\d+(?:\.\d+)?\b', text)]
            
            if numbers:
                # Find total amount using keywords first
                total_amount = 0.0
                total_match = re.search(r'(?:cost|spent|total|fare|bill|price|expense|paid)\s*(?:rs\.?|rupees|₹)?\s*(\d+(?:\.\d+)?)', text)
                if total_match:
                    total_amount = float(total_match.group(1))
                else:
                    # Look for currency prefix directly
                    curr_match = re.search(r'(?:rs\.?|rupees|₹)\s*(\d+(?:\.\d+)?)', text)
                    if curr_match:
                        total_amount = float(curr_match.group(1))
                    elif len(numbers) == 1:
                        total_amount = numbers[0]

                # Map payers: Search for "{member} paid {amount}" or similar
                payers_extracted_dict = {}
                for m in member_names:
                    pattern = r'\b' + re.escape(m.lower()) + r'\b\s+(?:paid|spent|cost|spent\s+about|gave)\s*(?:rs\.?|rupees|₹)?\s*(\d+(?:\.\d+)?)'
                    match = re.search(pattern, text)
                    if match:
                        payers_extracted_dict[m] = float(match.group(1))
                
                # Fallback: if no amounts extracted but member name is found, and there is one number, assume they paid
                mentioned_members = [m for m in member_names if re.search(r'\b' + re.escape(m.lower()) + r'\b', text)]
                if not payers_extracted_dict:
                    if mentioned_members and len(numbers) == 1:
                        payers_extracted_dict[mentioned_members[0]] = numbers[0]
                    elif len(mentioned_members) == 1:
                        payers_extracted_dict[mentioned_members[0]] = total_amount
                        
                payers_extracted = [{"name": name, "amount": amt} for name, amt in payers_extracted_dict.items()]
                
                if payers_extracted:
                    sum_payers = sum(p["amount"] for p in payers_extracted)
                    if total_amount == 0.0:
                        total_amount = sum_payers

                    # Map participants: find all mentioned members in the split/between/shared context
                    participants_mentioned = []
                    if any(kw in text for kw in ["split", "between", "shared", "participants", "only"]):
                        participants_mentioned = mentioned_members
                    
                    if participants_mentioned:
                        participants = [{"name": m, "amount": round(total_amount / len(participants_mentioned), 2)} for m in participants_mentioned]
                    else:
                        participants = [{"name": m, "amount": round(total_amount / len(member_names), 2)} for m in member_names]

                    # Title extraction
                    title = "Voice Expense"
                    match_kw = re.search(r'\b(for|on|at|towards)\b', text)
                    if match_kw:
                        kw = match_kw.group(1)
                        parts = re.split(r'\b' + re.escape(kw) + r'\b', text)
                        if len(parts) > 1:
                            title = parts[-1].strip().title()
                            title = re.split(r'\b(?:shared|only|participants|split|between)\b', title.lower())[0].strip()
                            title = re.split(r'[.!?]', title)[0].strip().title()

                    # Category mapping, including hotel/accommodation
                    category = "Other"
                    categories_map = {
                        "hotel": "Hotel", "room": "Hotel", "stay": "Hotel", "accommodation": "Hotel", "resort": "Hotel", "airbnb": "Hotel",
                        "food": "Food", "dinner": "Food", "lunch": "Food", "breakfast": "Food", "restaurant": "Food", "meal": "Food",
                        "taxi": "Transportation", "cab": "Transportation", "uber": "Transportation", "flight": "Transportation", "train": "Transportation", "bus": "Transportation", "transport": "Transportation", "fare": "Transportation",
                        "fuel": "Fuel", "petrol": "Fuel", "diesel": "Fuel", "gas": "Fuel",
                        "shopping": "Shopping", "clothes": "Shopping",
                        "activities": "Activities", "tour": "Activities", "museum": "Tickets", "ticket": "Tickets"
                    }
                    for kw, cat in categories_map.items():
                        if kw in text:
                            category = cat
                            break

                    regex_result = {
                        "title": title or "Voice Expense",
                        "amount": total_amount,
                        "category": category,
                        "payers": payers_extracted,
                        "participants": participants,
                        "split_type": "Equal",
                        "description": f"Regex matched: {transcript}"
                    }
                    
                    if payers_extracted:
                        regex_result["payer"] = payers_extracted[0]["name"]
                    else:
                        regex_result["payer"] = ""
                        
                    if len(payers_extracted) > 1 and abs(sum_payers - total_amount) > 0.01:
                        print("[ExpenseService] Regex sum mismatch. Fallback to AI.")
                        regex_result = None
                    else:
                        print(f"[ExpenseService] Regex parsed successfully: {regex_result}")
        except Exception as e_regex:
            import traceback
            print(f"[ExpenseService] Regex parsing error: {e_regex}\n{traceback.format_exc()}")
            regex_result = None

        # 2. Fallback to AI extraction if regex fails
        extracted = None
        ai_response_str = "Not Invoked"
        if regex_result:
            extracted = regex_result
        else:
            print("[ExpenseService] Regex failed or was incomplete. Calling AI Service...")
            try:
                extracted = await AIService.parse_voice_transcript(transcript, member_names, trip_id, user_id, db)
                ai_response_str = json.dumps(extracted)
            except Exception as e_ai:
                import traceback
                print(f"[ExpenseService] AI Service parsing failed: {e_ai}\n{traceback.format_exc()}")
                extracted = {}

        # 3. Post-Processing & Calculations
        total_amount = float(extracted.get("amount") or 0.0)
        payers = extracted.get("payers") or []
        participants = extracted.get("participants") or []
        warning = None

        if len(payers) > 0:
            sum_payers = sum(float(p.get("amount") or 0.0) for p in payers)
            if total_amount <= 0.0:
                total_amount = sum_payers
                extracted["amount"] = total_amount
            else:
                if abs(sum_payers - total_amount) > 0.01:
                    warning = "Multiple payer amounts do not match the total."
                    extracted["warning"] = warning
                    extracted["sum_payers"] = sum_payers

        # 4. Perform Detailed Validation Checks
        errors = []
        if total_amount <= 0.0:
            errors.append("No expense amount detected.")
        if not extracted.get("category") or extracted.get("category") == "":
            errors.append("Expense category missing.")
        if not participants:
            errors.append("Participants could not be identified.")

        if errors:
            extracted["errors"] = errors

        # 5. Database Auditing & Logging
        try:
            log_record = db.query(VoiceLog).filter(VoiceLog.trip_id == trip_id).order_by(VoiceLog.created_at.desc()).first()
            if log_record:
                log_record.ai_response = {
                    "engine": "Regex + AI",
                    "logs": {
                        "transcript": transcript,
                        "regex_result": json.dumps(regex_result) if regex_result else "No match",
                        "ai_response": ai_response_str,
                        "validation_result": json.dumps({"errors": errors, "warning": warning}),
                        "db_payload": json.dumps(extracted)
                    }
                }
                db.commit()
                print(f"[ExpenseService] Audit logs updated on VoiceLog ID: {log_record.id}")
        except Exception as e_log:
            print(f"[ExpenseService] Auditing failed to log details: {e_log}")

        return extracted

    @staticmethod
    def check_duplicate_expense(db: Session, trip_id: str, title: str, amount: float, date_obj: date) -> Dict[str, Any]:
        """
        Queries the database for a potential duplicate expense based on amount, date, and title.
        """
        start_date = date_obj - timedelta(days=2)
        end_date = date_obj + timedelta(days=2)
        min_amount = amount * 0.95
        max_amount = amount * 1.05

        duplicates = db.query(Expense).filter(
            Expense.trip_id == trip_id,
            Expense.amount >= min_amount,
            Expense.amount <= max_amount,
            Expense.date >= start_date,
            Expense.date <= end_date
        ).all()

        if duplicates:
            for dup in duplicates:
                if dup.title.lower() == title.lower() or dup.amount == amount:
                    return {
                        "is_duplicate": True,
                        "message": f"Potential duplicate detected: '{dup.title}' of amount {dup.amount} on {dup.date}."
                    }
            first_dup = duplicates[0]
            return {
                "is_duplicate": True,
                "message": f"Similar expense found: '{first_dup.title}' of amount {first_dup.amount} on {first_dup.date}."
            }

        return {
            "is_duplicate": False,
            "message": "No duplicates detected."
        }

    @staticmethod
    async def get_ai_category(db: Session, trip_id: str, title: str) -> str:
        """
        Classifies an expense title into standard category.
        """
        return await AIService.get_ai_category(title, trip_id, db)
