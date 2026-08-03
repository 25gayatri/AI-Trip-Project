import os
import time
import shutil
import glob
import subprocess
import tempfile
import traceback
import sys

# Self-healing path configuration for Windows to pick up WinGet FFmpeg
winget_pattern = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*\ffmpeg-*\bin")
matching_dirs = glob.glob(winget_pattern)
if matching_dirs:
    os.environ["PATH"] += os.pathsep + matching_dirs[0]
    print(f"[FFmpeg Self-Healing] Appended WinGet FFmpeg to PATH in WhisperService: {matching_dirs[0]}")

class WhisperService:
    @staticmethod
    def transcribe_audio(file_path: str) -> str:
        """
        Transcribe audio using local OpenAI Whisper.
        Uses subprocess as primary method for strict stdout/stderr logging and UTF-8 handling.
        Falls back to in-process execution if subprocess fails.
        """
        start_time = time.time()
        filename = os.path.basename(file_path)
        print(f"\n==================================================")
        print(f"[WHISPER SERVICE START] Audio file: {filename}")
        print(f"==================================================")
        
        # 1. Determine audio duration using ffprobe
        audio_duration = 0.0
        try:
            cmd_probe = [
                "ffprobe",
                "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                file_path
            ]
            res_probe = subprocess.run(cmd_probe, capture_output=True, text=True, timeout=10.0)
            if res_probe.returncode == 0:
                audio_duration = float(res_probe.stdout.strip())
                print(f"[WhisperService] Audio duration (ffprobe): {audio_duration:.2f} seconds")
            else:
                print(f"[WhisperService] ffprobe failed with return code {res_probe.returncode}: {res_probe.stderr}")
        except Exception as e_dur:
            print(f"[WhisperService] Could not determine audio duration: {e_dur}")

        # 2. Check general dependencies
        if shutil.which("ffmpeg") is None:
            print("[WHISPER PROCESSING ERROR] FFmpeg not found in PATH")
            raise Exception("FFmpeg not found")

        # 3. Setup subprocess execution
        venv_bin = os.path.dirname(sys.executable)
        whisper_bin = os.path.join(venv_bin, "whisper.exe")
        if not os.path.exists(whisper_bin):
            whisper_bin = shutil.which("whisper") or "whisper"

        temp_dir = tempfile.mkdtemp()
        cmd = [
            whisper_bin,
            file_path,
            "--model", "base",
            "--output_dir", temp_dir,
            "--output_format", "txt"
        ]
        
        command_str = " ".join(cmd)
        print(f"[WhisperService] Uploaded filename: {filename}")
        print(f"[WhisperService] Whisper command: {command_str}")

        stdout = ""
        stderr = ""
        text = ""
        subprocess_failed = False

        try:
            print("[WhisperService] Executing Whisper subprocess...")
            res = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=180.0
            )
            stdout = res.stdout
            stderr = res.stderr
            
            # Print detailed logs safely to prevent encoding crashes
            try:
                print(f"[WhisperService] Whisper stdout:\n{stdout}")
                print(f"[WhisperService] Whisper stderr:\n{stderr}")
            except UnicodeEncodeError:
                safe_stdout = stdout.encode('utf-8', errors='replace').decode('utf-8')
                safe_stderr = stderr.encode('utf-8', errors='replace').decode('utf-8')
                print(f"[WhisperService] Whisper stdout (safe):\n{safe_stdout}")
                print(f"[WhisperService] Whisper stderr (safe):\n{safe_stderr}")

            if res.returncode != 0:
                raise Exception(f"Whisper subprocess returned non-zero exit code: {res.returncode}")

            txt_files = glob.glob(os.path.join(temp_dir, "*.txt"))
            if not txt_files:
                raise Exception("Whisper transcription did not generate any output file.")

            with open(txt_files[0], "r", encoding="utf-8") as f:
                text = f.read().strip()

        except Exception as e_sub:
            print(f"[WhisperService] Subprocess execution failed: {e_sub}")
            tb_sub = traceback.format_exc()
            try:
                print(f"[WhisperService] Full Subprocess Traceback:\n{tb_sub}")
            except UnicodeEncodeError:
                print(f"[WhisperService] Full Subprocess Traceback (safe):\n{tb_sub.encode('utf-8', errors='replace').decode('utf-8')}")
            subprocess_failed = True

        # Cleanup temp directory
        try:
            shutil.rmtree(temp_dir)
        except Exception as e_rm:
            print(f"[WhisperService] Failed to clean up temp dir: {e_rm}")

        # 4. Fallback: In-process library execution
        if subprocess_failed:
            print("[WhisperService] Attempting in-process library fallback...")
            try:
                import torch
                import torchaudio
                import whisper
                
                print("[WhisperService] Loading base model in-process...")
                model = whisper.load_model("base")
                print(f"[WhisperService] Running in-process transcription on: {file_path}")
                result = model.transcribe(file_path)
                text = result.get("text", "").strip()
            except Exception as e_inproc:
                tb_inproc = traceback.format_exc()
                try:
                    print(f"[WhisperService] In-process execution failed: {e_inproc}\n{tb_inproc}")
                except UnicodeEncodeError:
                    print(f"[WhisperService] In-process execution failed (safe): {e_inproc}\n{tb_inproc.encode('utf-8', errors='replace').decode('utf-8')}")
                
                # Check specific audio loading failures
                err_msg = str(e_inproc)
                if "Failed to load audio" in err_msg or "Invalid data found" in err_msg or "EBML" in err_msg or "opening input" in err_msg:
                    raise Exception("Audio file could not be decoded")
                raise Exception(f"Whisper execution error: {err_msg}")

        # Log final success safely
        duration = time.time() - start_time
        try:
            print(f"[WHISPER PROCESSING SUCCESS] Duration: {duration:.2f}s | Result: {text}")
        except UnicodeEncodeError:
            safe_text = text.encode('utf-8', errors='replace').decode('utf-8')
            print(f"[WHISPER PROCESSING SUCCESS] Duration: {duration:.2f}s | Result (safe): {safe_text}")

        return text
