from typing import List, Dict, Optional
from datetime import date
import os
import json
import base64
import tempfile
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, File, UploadFile, Form
from fastapi.responses import JSONResponse
from sqlalchemy import func
from sqlalchemy.orm import Session
from backend.app.database.connection import get_db
from backend.app.models.models import Trip, Member, Expense, ExpensePayer, ExpenseShare
from backend.app.schemas.schemas import (
    ExpenseCreate, ExpenseResponse, BudgetDashboardResponse, 
    SettlementResponse, OCRScanResponse, DuplicateCheckRequest, DuplicateCheckResponse
)
from backend.app.auth.jwt import get_current_user
from backend.app.models.models import User
from backend.app.services.settlement import SettlementService
from backend.app.services.expense_service import ExpenseService
from backend.app.services.ai_service import AIService

router = APIRouter(tags=["Expenses"])

@router.post("/api/trips/{trip_id}/expenses", response_model=ExpenseResponse, status_code=status.HTTP_201_CREATED)
def create_expense(
    trip_id: str,
    expense_in: ExpenseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Create an expense with custom payers (multi-payer) and shared participants.
    Validates that the sum of payments and sum of shares match the total expense amount.
    """
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    # 1. Validation
    eps = 0.01
    total_paid = sum(p.amount for p in expense_in.payers)
    total_shared = sum(s.amount for s in expense_in.shares)

    if abs(total_paid - expense_in.amount) > eps:
        raise HTTPException(
            status_code=400,
            detail=f"Sum of payers ({total_paid}) does not match the expense amount ({expense_in.amount})"
        )
    if abs(total_shared - expense_in.amount) > eps:
        raise HTTPException(
            status_code=400,
            detail=f"Sum of shares ({total_shared}) does not match the expense amount ({expense_in.amount})"
        )

    # Validate that all member IDs belong to the trip
    member_ids = {m.id for m in db.query(Member.id).filter(Member.trip_id == trip_id).all()}
    for p in expense_in.payers:
        if p.member_id not in member_ids:
            raise HTTPException(status_code=400, detail=f"Member ID {p.member_id} is not part of this trip")
    for s in expense_in.shares:
        if s.member_id not in member_ids:
            raise HTTPException(status_code=400, detail=f"Member ID {s.member_id} is not part of this trip")

    # 2. Save core expense
    new_expense = Expense(
        trip_id=trip_id,
        title=expense_in.title,
        category=expense_in.category,
        amount=expense_in.amount,
        date=expense_in.date,
        notes=expense_in.notes,
        receipt_image=expense_in.receipt_image,
        created_by=current_user.id
    )
    db.add(new_expense)
    db.commit()
    db.refresh(new_expense)

    # 3. Save payers
    for p in expense_in.payers:
        payer = ExpensePayer(
            expense_id=new_expense.id,
            member_id=p.member_id,
            amount=p.amount
        )
        db.add(payer)

    # 4. Save shares
    for s in expense_in.shares:
        share = ExpenseShare(
            expense_id=new_expense.id,
            member_id=s.member_id,
            amount=s.amount
        )
        db.add(share)

    db.commit()
    db.refresh(new_expense)
    return new_expense

@router.get("/api/trips/{trip_id}/expenses", response_model=List[ExpenseResponse])
def list_expenses(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    List all expenses for a specific trip.
    """
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    expenses = db.query(Expense).filter(Expense.trip_id == trip_id).order_by(Expense.date.desc(), Expense.created_at.desc()).all()
    return expenses

@router.delete("/api/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(expense_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Delete an expense.
    """
    expense = db.query(Expense).filter(Expense.id == expense_id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
        
    trip = db.query(Trip).filter(Trip.id == expense.trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    # Authorize: Only Trip Owner (trip.created_by) or Expense Creator (expense.created_by) can delete it
    if trip.created_by != current_user.id and expense.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this expense")
        
    db.delete(expense)
    db.commit()
    return None

@router.get("/api/trips/{trip_id}/budget-dashboard", response_model=BudgetDashboardResponse)
def get_budget_dashboard(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Get budget statistics: total budget, spent, remaining, and categories/daily trend arrays.
    """
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    # 1. Total spent
    total_spent = db.query(func.sum(Expense.amount)).filter(Expense.trip_id == trip_id).scalar() or 0.0

    # 2. Spend by category
    category_spending_raw = db.query(
        Expense.category,
        func.sum(Expense.amount)
    ).filter(Expense.trip_id == trip_id).group_by(Expense.category).all()
    
    category_spending = [{"category": row[0], "amount": float(row[1])} for row in category_spending_raw]

    # 3. Daily spending trend
    daily_spending_raw = db.query(
        Expense.date,
        func.sum(Expense.amount)
    ).filter(Expense.trip_id == trip_id).group_by(Expense.date).order_by(Expense.date.asc()).all()
    
    daily_spending = [{"date": row[0], "amount": float(row[1])} for row in daily_spending_raw]

    return {
        "budget": trip.budget,
        "total_spent": total_spent,
        "remaining_budget": max(trip.budget - total_spent, 0),
        "category_spending": category_spending,
        "daily_spending": daily_spending
    }

@router.get("/api/trips/{trip_id}/settlements", response_model=SettlementResponse)
def get_settlements(trip_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Calculate settlements and return optimized transactions.
    """
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    members = db.query(Member).filter(Member.trip_id == trip_id).all()
    expenses = db.query(Expense).filter(Expense.trip_id == trip_id).all()

    settlement_data = SettlementService.calculate_settlements(members, expenses)
    return settlement_data

@router.post("/api/trips/{trip_id}/expenses/scan-receipt")
async def scan_receipt(
    trip_id: str,
    file: UploadFile = File(...),
    voice_transcript: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    import traceback
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        return JSONResponse(
            status_code=404,
            content={
                "success": False,
                "message": "Trip not found",
                "details": "Trip ID does not exist in the database."
            }
        )
        
    try:
        print(f"[scan_receipt] Starting scan for file: {file.filename}")
        contents = await file.read()
        
        # Create base64 representation of uploaded file
        import base64
        mime_type = file.content_type or "image/png"
        uploaded_image_base64 = f"data:{mime_type};base64," + base64.b64encode(contents).decode("utf-8")
        
        scanned_data = await ExpenseService.process_receipt_scan(db, trip_id, contents, file.filename, str(current_user.id), voice_transcript)
        
        if isinstance(scanned_data, dict):
            scanned_data["uploaded_image_base64"] = uploaded_image_base64
            
        if isinstance(scanned_data, dict) and scanned_data.get("engine", "").startswith("Error parsing"):
            return JSONResponse(
                status_code=400,
                content={
                    "success": False,
                    "message": "OCR processing failed",
                    "details": scanned_data.get("engine", "Failed to parse receipt text.")
                }
            )
            
        return scanned_data
    except Exception as e:
        print("[scan_receipt] Error processing receipt scan:")
        traceback.print_exc()
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "message": "OCR processing failed",
                "details": str(e)
            }
        )

@router.post("/api/voice-expense")
async def voice_expense(
    file: UploadFile = File(...),
    trip_id: str = Form(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Step 1: Upload voice recording and transcribe it.
    """
    print(f"[Voice Pipeline] Recording Completed / Audio Uploaded. Filename: {file.filename}, Trip ID: {trip_id}")
    
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
        
    contents = await file.read()
    
    try:
        print("[Voice Pipeline] Starting Whisper transcription...")
        transcript = await ExpenseService.transcribe_voice_audio(db, trip_id, contents, file.filename)
        try:
            print(f"[Voice Pipeline] Whisper Response: {transcript}")
        except UnicodeEncodeError:
            safe_transcript = transcript.encode('utf-8', errors='replace').decode('utf-8')
            print(f"[Voice Pipeline] Whisper Response (safe): {safe_transcript}")
        return {"transcript": transcript}
    except UnicodeEncodeError as uee:
        import traceback
        tb = traceback.format_exc()
        try:
            print(f"[Voice Pipeline] UnicodeEncodeError: {uee}\n{tb}")
        except Exception:
            pass
        raise HTTPException(
            status_code=400,
            detail=f"Unicode encoding error: {str(uee)}. Unable to output transcript representation."
        )
    except Exception as e:
        import traceback
        tb = traceback.format_exc()
        try:
            print(f"[Voice Pipeline] Transcription failed: {e}\n{tb}")
        except UnicodeEncodeError:
            try:
                safe_e = str(e).encode('utf-8', errors='replace').decode('utf-8')
                print(f"[Voice Pipeline] Transcription failed (safe): {safe_e}\n{tb}")
            except Exception:
                pass
        err_msg = str(e)
        
        # Specific errors matching user requirements
        status_code = 503
        if "Whisper package not installed" in err_msg:
            detail = "Whisper package not installed"
        elif "Torch not installed" in err_msg:
            detail = "Torch not installed"
        elif "Torchaudio not installed" in err_msg:
            detail = "Torchaudio not installed"
        elif "FFmpeg not found" in err_msg:
            detail = "FFmpeg not found"
        elif "Whisper model download failed" in err_msg:
            detail = "Whisper model download failed"
        elif "Incorrect Python environment" in err_msg:
            detail = "Incorrect Python environment"
        elif "Audio file could not be decoded" in err_msg:
            status_code = 400
            detail = "Audio file could not be decoded"
        else:
            status_code = 500
            detail = f"Audio transcription failed: {err_msg}"
            
        raise HTTPException(status_code=status_code, detail=detail)

@router.get("/api/trips/{trip_id}/settlements/explain")
async def explain_trip_settlements(
    trip_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Generate a natural language explanation of settlements using local Llama/Gemini.
    """
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    members = db.query(Member).filter(Member.trip_id == trip_id).all()
    expenses = db.query(Expense).filter(Expense.trip_id == trip_id).all()

    settlements = SettlementService.calculate_settlements(members, expenses)
    explanation = await AIService.explain_settlements(settlements, trip.name, trip.id, str(current_user.id), db)
    return {"explanation": explanation}

def levenshtein_distance(s1: str, s2: str) -> int:
    if len(s1) < len(s2):
        return levenshtein_distance(s2, s1)
    if len(s2) == 0:
        return len(s1)

    previous_row = range(len(s2) + 1)
    for i, c1 in enumerate(s1):
        current_row = [i + 1]
        for j, c2 in enumerate(s2):
            insertions = previous_row[j + 1] + 1
            deletions = current_row[j] + 1
            substitutions = previous_row[j] + (c1 != c2)
            current_row.append(min(insertions, deletions, substitutions))
        previous_row = current_row

    return previous_row[-1]

def find_best_member_match(name: str, members: List[Member]):
    name_clean = name.strip().lower()
    
    # 1. Exact match
    for m in members:
        if m.name.strip().lower() == name_clean:
            return m, 'exact', None
            
    # 2. Fuzzy match
    best_m = None
    best_dist = 999
    for m in members:
        m_name_clean = m.name.strip().lower()
        dist = levenshtein_distance(name_clean, m_name_clean)
        if dist < best_dist:
            best_dist = dist
            best_m = m
            
    if best_dist <= 1:
        # Distance 1: High confidence auto-match
        return best_m, 'high', None
    elif best_dist == 2:
        # Distance 2: Medium confidence suggestion
        return best_m, 'medium', best_m.name
        
    return None, 'none', None

class ResolveMappingItem(BaseModel):
    action: str  # "add_guest" | "invite" | "replace" | "confirm_fuzzy"
    email: Optional[str] = None
    phone: Optional[str] = None
    replace_with_member_id: Optional[str] = None

class PayerShareItem(BaseModel):
    name: str
    amount: float

class ParsedExpenseData(BaseModel):
    title: str
    amount: float
    category: str
    payers: List[PayerShareItem]
    participants: List[PayerShareItem]
    split_type: Optional[str] = "Equal"
    description: Optional[str] = ""
    errors: Optional[List[str]] = None
    warning: Optional[str] = None

class VoiceProcessRequest(BaseModel):
    trip_id: str
    transcript: Optional[str] = None
    resolve_mappings: Optional[Dict[str, ResolveMappingItem]] = None
    parsed_data: Optional[ParsedExpenseData] = None

@router.post("/api/voice-expense/parse")
async def voice_expense_parse(
    req: VoiceProcessRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Parse transcript using regex/AI without saving to database.
    """
    trip = db.query(Trip).filter(Trip.id == req.trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
        
    members = db.query(Member).filter(Member.trip_id == req.trip_id).all()
    if not members:
        raise HTTPException(status_code=400, detail="No members seeded in this trip group.")
    member_names = [m.name for m in members]
    
    try:
        extracted = await ExpenseService.parse_voice_transcript(db, req.trip_id, req.transcript or "", member_names, str(current_user.id))
        
        # Log final API response safely
        try:
            print(f"[Voice Pipeline] Final API Response: {json.dumps(extracted)}")
        except UnicodeEncodeError:
            try:
                safe_ext = json.dumps(extracted).encode('utf-8', errors='replace').decode('utf-8')
                print(f"[Voice Pipeline] Final API Response (safe): {safe_ext}")
            except Exception:
                pass
        
        if extracted.get("errors") or extracted.get("warning"):
            return JSONResponse(status_code=200, content={
                "status": "validation_warning",
                "errors": extracted.get("errors", []),
                "warning": extracted.get("warning"),
                "parsed_data": extracted
            })
            
        return JSONResponse(status_code=200, content={
            "status": "success",
            "parsed_data": extracted
        })
    except Exception as gemini_err:
        print(f"[Voice Pipeline] Parsing failed: {gemini_err}")
        return JSONResponse(status_code=200, content={
            "status": "validation_warning",
            "errors": [str(gemini_err)],
            "parsed_data": {
                "title": "Voice Expense",
                "amount": 0.0,
                "category": "Other",
                "payers": [],
                "participants": []
            }
        })

@router.post("/api/voice-expense/process")
async def voice_expense_process(
    req: VoiceProcessRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Step 2: Take edited transcript or parsed data, map members, resolve names, and save to DB.
    """
    print(f"[Voice Pipeline] Received request for processing. Has parsed_data: {bool(req.parsed_data)}")
    
    trip = db.query(Trip).filter(Trip.id == req.trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
        
    members = db.query(Member).filter(Member.trip_id == req.trip_id).all()
    if not members:
        raise HTTPException(status_code=400, detail="No members seeded in this trip group.")
    member_names = [m.name for m in members]
    
    # 1. Parse or use pre-parsed data
    if req.parsed_data:
        extracted = req.parsed_data.model_dump()
    else:
        try:
            extracted = await ExpenseService.parse_voice_transcript(db, req.trip_id, req.transcript or "", member_names, str(current_user.id))
        except Exception as gemini_err:
            raise HTTPException(status_code=400, detail=f"Voice parsing failed: {str(gemini_err)}")
            
    amount = extracted.get("amount", 0.0)
    title = extracted.get("title", "Voice Expense")
    category = extracted.get("category", "Other")
    description = extracted.get("description", "")
    
    # Check validation issues:
    errors = []
    payers_data = extracted.get("payers", [])
    participants_data = extracted.get("participants", [])

    sum_payers = sum(float(p.get("amount", 0.0)) for p in payers_data)
    if amount <= 0.0 and len(payers_data) > 0:
        amount = sum_payers
        extracted["amount"] = amount

    if amount <= 0.0:
        errors.append("No expense amount detected.")
    if not category:
        errors.append("Expense category missing.")
    if not participants_data:
        errors.append("Participants could not be identified.")

    # Payer amount verification
    warning = None
    if len(payers_data) > 0 and abs(sum_payers - amount) > 0.01:
        warning = "Multiple payer amounts do not match the total."
        # If user did not submit custom resolved parsed_data, prompt them
        if not req.parsed_data:
            return JSONResponse(status_code=200, content={
                "status": "validation_warning",
                "warning": warning,
                "parsed_data": extracted
            })

    if errors:
        return JSONResponse(status_code=200, content={
            "status": "validation_warning",
            "errors": errors,
            "parsed_data": extracted
        })
        
    # Resolve names using mappings
    resolve_mappings = req.resolve_mappings or {}
    unknown_names = []
    fuzzy_warnings = {}
    resolved_names = {}
    
    # We get all names from extracted payers and participants
    extracted_names = set()
    for p in extracted.get("payers", []):
        if p.get("name"):
            extracted_names.add(p["name"])
    for part in extracted.get("participants", []):
        if part.get("name"):
            extracted_names.add(part["name"])
            
    for name in extracted_names:
        # Check mapping first
        if name in resolve_mappings:
            mapping = resolve_mappings[name]
            if mapping.action == "add_guest":
                new_member = Member(
                    trip_id=req.trip_id,
                    name=name,
                    role="guest",
                    status="joined",
                    is_registered=False,
                    joined_at=datetime.utcnow()
                )
                db.add(new_member)
                db.commit()
                db.refresh(new_member)
                # Refresh members list
                members = db.query(Member).filter(Member.trip_id == req.trip_id).all()
                resolved_names[name] = new_member
                
            elif mapping.action == "invite" and mapping.email:
                user_id = None
                is_registered = False
                status = "joined"
                role = "member"
                
                user = db.query(User).filter(User.email == mapping.email).first()
                if user:
                    user_id = user.id
                    is_registered = True
                else:
                    status = "pending"
                    
                new_member = Member(
                    trip_id=req.trip_id,
                    name=name,
                    email=mapping.email,
                    phone=mapping.phone,
                    user_id=user_id,
                    is_registered=is_registered,
                    role=role,
                    status=status,
                    joined_at=datetime.utcnow()
                )
                db.add(new_member)
                db.commit()
                db.refresh(new_member)
                members = db.query(Member).filter(Member.trip_id == req.trip_id).all()
                resolved_names[name] = new_member
                
            elif (mapping.action == "replace" or mapping.action == "confirm_fuzzy") and mapping.replace_with_member_id:
                matched = db.query(Member).filter(Member.id == mapping.replace_with_member_id).first()
                if matched:
                    resolved_names[name] = matched
                else:
                    unknown_names.append(name)
        else:
            # Match without mapping
            matched_member, confidence, suggestion = find_best_member_match(name, members)
            if confidence == 'exact':
                resolved_names[name] = matched_member
            elif confidence == 'high':
                resolved_names[name] = matched_member
            elif confidence == 'medium':
                fuzzy_warnings[name] = {
                    "suggestion": suggestion,
                    "member_id": matched_member.id
                }
            else:
                unknown_names.append(name)
                
    # If there are unresolved names, return a validation warning JSON
    if unknown_names or fuzzy_warnings:
        return JSONResponse(status_code=200, content={
            "status": "unresolved_members",
            "unknown": unknown_names,
            "fuzzy": fuzzy_warnings,
            "parsed_data": extracted
        })
        
    # Map payers
    payers_data = extracted.get("payers", [])
    payers_to_save = []
    
    if not payers_data:
        creator_member = db.query(Member).filter(Member.trip_id == req.trip_id, Member.name == current_user.full_name).first()
        payer_member = creator_member or members[0]
        payers_to_save.append((payer_member, amount))
    else:
        for p in payers_data:
            p_name = p.get("name")
            p_amt = p.get("amount", 0.0)
            matched_member = None
            if p_name and p_name in resolved_names:
                matched_member = resolved_names[p_name]
            if not matched_member:
                creator_member = db.query(Member).filter(Member.trip_id == req.trip_id, Member.name == current_user.full_name).first()
                matched_member = creator_member or members[0]
            payers_to_save.append((matched_member, p_amt))
            
    # Verify sum of payers
    sum_payers = sum(p[1] for p in payers_to_save)
    if abs(sum_payers - amount) > 0.01:
        diff = amount - sum_payers
        payers_to_save[0] = (payers_to_save[0][0], round(payers_to_save[0][1] + diff, 2))
        
    # Map participants
    participants_data = extracted.get("participants", [])
    shares_to_save = []
    
    if not participants_data:
        num_members = len(members)
        split_amt = round(amount / num_members, 2)
        for idx, m in enumerate(members):
            amt = split_amt
            if idx == 0:
                amt = round(amount - (split_amt * (num_members - 1)), 2)
            shares_to_save.append((m, amt))
    else:
        for part in participants_data:
            p_name = part.get("name")
            p_amt = part.get("amount", 0.0)
            matched_member = None
            if p_name and p_name in resolved_names:
                matched_member = resolved_names[p_name]
            if matched_member:
                shares_to_save.append((matched_member, p_amt))
        if not shares_to_save:
            num_members = len(members)
            split_amt = round(amount / num_members, 2)
            for idx, m in enumerate(members):
                amt = split_amt
                if idx == 0:
                    amt = round(amount - (split_amt * (num_members - 1)), 2)
                shares_to_save.append((m, amt))
        else:
            sum_shares = sum(s[1] for s in shares_to_save)
            if abs(sum_shares - amount) > 0.01:
                diff = amount - sum_shares
                shares_to_save[0] = (shares_to_save[0][0], round(shares_to_save[0][1] + diff, 2))
                
    # Save the core expense
    new_expense = Expense(
        trip_id=req.trip_id,
        title=title,
        category=category,
        amount=amount,
        date=date.today(),
        notes=f"Voice parsed: {description}" if description else "Voice parsed entry",
        created_by=current_user.id
    )
    db.add(new_expense)
    db.commit()
    db.refresh(new_expense)
    
    # Save payers
    for m, amt in payers_to_save:
        db.add(ExpensePayer(expense_id=new_expense.id, member_id=m.id, amount=amt))
        
    # Save shares
    for m, amt in shares_to_save:
        db.add(ExpenseShare(expense_id=new_expense.id, member_id=m.id, amount=amt))
        
    db.commit()
    db.refresh(new_expense)
    
    print(f"[Voice Pipeline] Database Saved. Expense ID: {new_expense.id}, Title: {new_expense.title}")
    return ExpenseResponse.model_validate(new_expense)

@router.post("/api/trips/{trip_id}/expenses/check-duplicate", response_model=DuplicateCheckResponse)
def check_duplicate(
    trip_id: str,
    req: DuplicateCheckRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return ExpenseService.check_duplicate_expense(db, trip_id, req.title, req.amount, req.date)

@router.post("/api/expenses/categorize")
async def categorize_expense(
    title: str = Form(...),
    current_user: User = Depends(get_current_user)
):
    category = await ExpenseService.get_ai_category(title)
    return {"category": category}
