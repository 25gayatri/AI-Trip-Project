import os
import sys

# Configure stdout and stderr to use UTF-8 encoding
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

# Override builtins.open to use utf-8 by default for text files
import builtins
original_open = builtins.open

def utf8_open(file, *args, **kwargs):
    mode = args[0] if len(args) > 0 else kwargs.get('mode', 'r')
    if 'b' not in mode and 'encoding' not in kwargs:
        kwargs['encoding'] = 'utf-8'
    return original_open(file, *args, **kwargs)

builtins.open = utf8_open

import time
import shutil
import httpx
from typing import Optional
from fastapi import FastAPI, Depends, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import text

from backend.app.database.connection import init_tables, get_db, engine
from backend.app.config import settings
from backend.app.api import auth, trips, expenses, chat, admin
from backend.app.services.image_service import ImageService

# Self-healing path configuration for Windows to pick up WinGet FFmpeg
import glob
winget_pattern = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*\ffmpeg-*\bin")
matching_dirs = glob.glob(winget_pattern)
if matching_dirs:
    os.environ["PATH"] += os.pathsep + matching_dirs[0]
    print(f"[FFmpeg Self-Healing] Appended WinGet FFmpeg to PATH: {matching_dirs[0]}")

app = FastAPI(
    title="AI Smart Trip Planner & Expense Manager API",
    description="Backend API for managing trip itineraries, location services, and shared bills.",
    version="1.0.0"
)

# Configure CORS
cors_origins_str = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8000")
cors_origins = [origin.strip() for origin in cors_origins_str.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi.responses import JSONResponse
import traceback

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    tb = traceback.format_exc()
    try:
        print(f"[GLOBAL EXCEPTION] {exc}\n{tb}")
    except UnicodeEncodeError:
        try:
            safe_exc = str(exc).encode('utf-8', errors='replace').decode('utf-8')
            print(f"[GLOBAL EXCEPTION] {safe_exc}\n{tb}")
        except Exception:
            pass
            
    if isinstance(exc, UnicodeEncodeError):
        return JSONResponse(
            status_code=400,
            content={
                "detail": f"Unicode encoding error: {str(exc)}. System console is unable to print Unicode characters. Ensure stdout/stderr are set to UTF-8.",
                "exception": "UnicodeEncodeError",
                "traceback": tb
            }
        )
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"Internal Server Error: {str(exc)}",
            "exception": type(exc).__name__,
            "traceback": tb
        }
    )

# Helper to format timestamps for logging
def datetime_str():
    from datetime import datetime
    return datetime.utcnow().isoformat()

# HTTP Request/Response Logging Middleware
@app.middleware("http")
async def log_requests(request: Request, call_next):
    start_time = time.time()
    print(f"[HTTP REQUEST] Timestamp={datetime_str()} | Method={request.method} | Path={request.url.path}")
    try:
        response = await call_next(request)
        process_time = time.time() - start_time
        print(f"[HTTP RESPONSE] Timestamp={datetime_str()} | Method={request.method} | Path={request.url.path} | Status={response.status_code} | Duration={process_time:.2f}s")
        return response
    except Exception as e:
        process_time = time.time() - start_time
        print(f"[HTTP ERROR] Timestamp={datetime_str()} | Method={request.method} | Path={request.url.path} | Error={str(e)} | Duration={process_time:.2f}s")
        raise e

def run_whisper_startup_test():
    """
    Run a real startup test of Whisper:
    - Generates a dummy silent WAV audio file.
    - Imports whisper.
    - Loads the base model.
    - Transcribes the audio.
    """
    import tempfile
    import wave
    import struct
    
    print("[Whisper Startup Test] Generating 1-second silent WAV file...")
    fd, path = tempfile.mkstemp(suffix=".wav")
    try:
        os.close(fd)
        sample_rate = 16000
        duration = 1.0
        num_samples = int(sample_rate * duration)
        with wave.open(path, 'w') as wav_file:
            wav_file.setnchannels(1)
            wav_file.setsampwidth(2)
            wav_file.setframerate(sample_rate)
            for _ in range(num_samples):
                data = struct.pack('<h', 0)
                wav_file.writeframesraw(data)
                
        print("[Whisper Startup Test] Importing whisper and loading base model...")
        import whisper
        model = whisper.load_model("base")
        
        print("[Whisper Startup Test] Transcribing WAV file using loaded model...")
        result = model.transcribe(path)
        print(f"[Whisper Startup Test] Completed successfully. Transcription result: '{result.get('text', '')}'")
        return True, "Success"
    except Exception as e:
        print(f"[Whisper Startup Test] Failed: {e}")
        return False, str(e)
    finally:
        try:
            os.unlink(path)
        except Exception:
            pass

# Startup verification function
def run_startup_validation():
    if os.environ.get("RENDER") == "true":
        print("\n==================================================")
        print("RUNNING BACKEND STARTUP VALIDATION (RENDER CLOUD)")
        print("==================================================")
        print("Detected Render environment. Skipping local heavy checks (Torch, Whisper, Ollama) to save memory.")
        try:
            with engine.connect() as conn:
                print(f"Database: Connected successfully (Dialect: {engine.dialect.name}) - OK")
        except Exception as db_err:
            print(f"Database connection warning/error: {db_err}")
        print("==================================================\n")
        return

    print("\n==================================================")
    print("RUNNING BACKEND STARTUP VALIDATION")
    print("==================================================")
    
    # 1. Environment Verification
    py_executable = sys.executable
    py_ver = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
    virtual_env = os.environ.get("VIRTUAL_ENV", "None")
    print(f"Python Executable: {py_executable}")
    print(f"Python Version: {py_ver}")
    print(f"Virtual Environment Path: {virtual_env}")

    validation_passed = True
    errors = []

    # 2. Torch
    try:
        import torch
        print(f"PyTorch: Installed (Version {torch.__version__}) - OK")
    except ImportError as e:
        errors.append(f"PyTorch (torch) is not installed: {e}")
        validation_passed = False

    # 3. Torchaudio
    try:
        import torchaudio
        print(f"Torchaudio: Installed (Version {torchaudio.__version__}) - OK")
    except ImportError as e:
        errors.append(f"Torchaudio is not installed: {e}")
        validation_passed = False

    # 4. Torchvision
    try:
        import torchvision
        print(f"Torchvision: Installed (Version {torchvision.__version__}) - OK")
    except ImportError as e:
        errors.append(f"Torchvision is not installed: {e}")
        validation_passed = False

    # 5. FFmpeg Check
    ffmpeg_path = shutil.which("ffmpeg")
    if ffmpeg_path:
        print(f"FFmpeg: Found at {ffmpeg_path} - OK")
    else:
        errors.append("FFmpeg is not installed or not in system PATH.")
        validation_passed = False

    # 6. Whisper & Real Transcription Test Run
    try:
        import whisper
        print("Whisper Package: Installed - OK")
        
        # Run real model load and transcription test
        test_success, test_msg = run_whisper_startup_test()
        if test_success:
            print("Whisper Startup Transcription Test: Passed - OK")
        else:
            errors.append(f"Whisper startup transcription test failed: {test_msg}")
            validation_passed = False
    except ImportError as e:
        errors.append(f"OpenAI Whisper (openai-whisper) is not installed: {e}")
        validation_passed = False

    # 7. Ollama
    try:
        response = httpx.get(f"{settings.OLLAMA_URL}/api/tags", timeout=2.0)
        if response.status_code == 200:
            print(f"Ollama: Running at {settings.OLLAMA_URL} - OK")
            models = response.json().get("models", [])
            model_names = [m.get("name") for m in models]
            target = settings.OLLAMA_MODEL
            has_model = False
            for name in model_names:
                if name == target or name.startswith(target + ":") or (target == "llama3.2:3b" and (name == "llama3.2:latest" or name == "llama3.2")):
                    has_model = True
                    break
            if has_model:
                print(f"Ollama Model '{target}': Pulled - OK")
            else:
                errors.append(f"Ollama model '{target}' is not pulled. Run: ollama pull {target}")
                validation_passed = False
        else:
            errors.append(f"Ollama returned status code {response.status_code} on health check.")
            validation_passed = False
    except Exception as e:
        errors.append(f"Cannot connect to Ollama at {settings.OLLAMA_URL}. Is Ollama daemon running? Error: {e}")
        validation_passed = False

    # 8. Gemini API Key
    if settings.GEMINI_API_KEY:
        print("Gemini API Key: Configured - OK")
    else:
        errors.append("GEMINI_API_KEY environment variable is missing or empty.")
        validation_passed = False

    # 9. Database Connection
    try:
        with engine.connect() as conn:
            print(f"Database: Connected successfully (Dialect: {engine.dialect.name}) - OK")
    except Exception as db_err:
        errors.append(f"Database connection failed: {db_err}")
        validation_passed = False

    # 10. PostgreSQL Specific Check
    is_postgres_configured = settings.DATABASE_URL.startswith("postgresql")
    is_postgres_active = (engine.dialect.name == "postgresql")
    if is_postgres_configured:
        if is_postgres_active:
            print("PostgreSQL connection: Active - OK")
        else:
            errors.append("PostgreSQL is configured but inactive (Fell back to SQLite).")
            validation_passed = False
    else:
        print("PostgreSQL connection: Not configured (Using SQLite) - OK")

    # 11. Environment Variables
    required_keys = ["JWT_SECRET", "GEOAPIFY_API_KEY", "OPENTRIPMAP_API_KEY", "OPENWEATHER_API_KEY"]
    for key in required_keys:
        val = getattr(settings, key, None)
        if val:
            print(f"Environment Config '{key}': Configured - OK")
        else:
            errors.append(f"Required configuration '{key}' is missing or empty.")
            validation_passed = False

    print("==================================================")
    if validation_passed:
        print("STARTUP VALIDATION PASSED SUCCESSFULLY")
    else:
        print("STARTUP VALIDATION FAILED")
        for err in errors:
            print(f"  - {err}")
    print("==================================================\n")

@app.on_event("startup")
def on_startup():
    init_tables()
    print("Database tables initialized.")
    run_startup_validation()

# Include routers
app.include_router(auth.router)
app.include_router(trips.router)
app.include_router(expenses.router)
app.include_router(chat.router)
app.include_router(admin.router)

@app.get("/api/images/destination")
async def get_destination_images(name: str, db: Session = Depends(get_db)):
    from fastapi import HTTPException
    if not name:
        raise HTTPException(status_code=400, detail="name parameter is required")
    return await ImageService.get_destination_images_cached(db, name)

@app.get("/")
def home():
    return {"status": "healthy", "service": "AI Trip Planner API"}

@app.get("/api/health")
async def health_endpoint(db: Session = Depends(get_db)):
    health_status = {}
    is_healthy = True
    
    # 1. Backend
    health_status["backend"] = "running"
    
    # 2. Database
    try:
        db.execute(text("SELECT 1"))
        health_status["database"] = "connected"
    except Exception as e:
        health_status["database"] = f"failed: {str(e)}"
        is_healthy = False

    # If running on Render, skip/mark local services as optional
    if os.environ.get("RENDER") == "true":
        health_status["mode"] = "render-cloud"
        health_status["whisper"] = "skipped (cloud mode)"
        health_status["torch"] = "skipped (cloud mode)"
        health_status["ffmpeg"] = "skipped (cloud mode)"
        health_status["ollama"] = "skipped (cloud mode)"
        # Still check Gemini as it's the cloud AI provider
        if settings.GEMINI_API_KEY:
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models?key={settings.GEMINI_API_KEY}"
                async with httpx.AsyncClient(timeout=2.0) as client:
                    response = await client.get(url)
                    if response.status_code == 200:
                        health_status["gemini"] = "available"
                    else:
                        health_status["gemini"] = f"failed: Status code {response.status_code}"
                        is_healthy = False
            except Exception as e:
                health_status["gemini"] = f"failed: {str(e)}"
                is_healthy = False
        else:
            health_status["gemini"] = "failed: API key missing"
            is_healthy = False

        status_code = 200 if is_healthy else 503
        return JSONResponse(status_code=status_code, content=health_status)

    # 3. Whisper
    try:
        import whisper
        # Try to load base model briefly to verify
        health_status["whisper"] = "installed"
    except ImportError:
        health_status["whisper"] = "failed: Whisper package not installed"
        is_healthy = False

    # 4. Torch
    try:
        import torch
        import torchaudio
        import torchvision
        health_status["torch"] = "installed"
    except ImportError as e:
        health_status["torch"] = f"failed: {str(e)}"
        is_healthy = False

    # 5. FFmpeg
    if shutil.which("ffmpeg") is not None:
        health_status["ffmpeg"] = "installed"
    else:
        health_status["ffmpeg"] = "failed: FFmpeg not found"
        is_healthy = False

    # 6. Ollama
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            response = await client.get(f"{settings.OLLAMA_URL}/api/tags")
            if response.status_code == 200:
                health_status["ollama"] = "running"
            else:
                health_status["ollama"] = f"failed: Status code {response.status_code}"
                is_healthy = False
    except Exception as e:
        health_status["ollama"] = f"failed: {str(e)}"
        is_healthy = False

    # 7. Gemini
    if settings.GEMINI_API_KEY:
        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models?key={settings.GEMINI_API_KEY}"
            async with httpx.AsyncClient(timeout=2.0) as client:
                response = await client.get(url)
                if response.status_code == 200:
                    health_status["gemini"] = "available"
                else:
                    health_status["gemini"] = f"failed: Status code {response.status_code}"
                    is_healthy = False
        except Exception as e:
            health_status["gemini"] = f"failed: {str(e)}"
            is_healthy = False
    else:
        health_status["gemini"] = "failed: API key missing"
        is_healthy = False

    status_code = 200 if is_healthy else 503
    return JSONResponse(status_code=status_code, content=health_status)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True)
