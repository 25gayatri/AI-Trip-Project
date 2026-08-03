import os
import shutil
from typing import Dict, Any
from PIL import Image

class TesseractOCRService:
    @staticmethod
    def scan_receipt(file_path: str) -> Dict[str, Any]:
        """
        Scan receipt using Tesseract OCR.
        Checks multiple standard paths for tesseract binary on Windows.
        """
        try:
            import pytesseract
            
            # Common Windows installation paths for Tesseract
            tess_paths = [
                r"C:\Program Files\Tesseract-OCR\tesseract.exe",
                r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
                os.path.join(os.environ.get("USERPROFILE", ""), "AppData", "Local", "Tesseract-OCR", "tesseract.exe")
            ]
            
            # Check if tesseract is in PATH
            if shutil.which("tesseract"):
                print("[OCR] Tesseract binary found on system PATH.")
            else:
                # Try locating it in standard paths
                found = False
                for path in tess_paths:
                    if os.path.exists(path):
                        pytesseract.pytesseract.tesseract_cmd = path
                        print(f"[OCR] Tesseract binary found at: {path}")
                        found = True
                        break
                if not found:
                    raise Exception("Tesseract binary (tesseract.exe) is not installed on the system or not in PATH.")

            print(f"[OCR] Running Tesseract on: {file_path}")
            img = Image.open(file_path)
            raw_text = pytesseract.image_to_string(img).strip()
            
            if not raw_text:
                raise Exception("Tesseract OCR completed but detected no text.")
                
            blocks = []
            try:
                # Use image_to_data to get word coordinate blocks
                d = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
                n_boxes = len(d['level'])
                for i in range(n_boxes):
                    conf_val = float(d['conf'][i])
                    text_val = d['text'][i].strip()
                    if text_val and conf_val >= 0:
                        x, y, w, h = d['left'][i], d['top'][i], d['width'][i], d['height'][i]
                        box = [
                            [float(x), float(y)],
                            [float(x + w), float(y)],
                            [float(x + w), float(y + h)],
                            [float(x), float(y + h)]
                        ]
                        blocks.append({
                            "text": text_val,
                            "confidence": conf_val / 100.0,
                            "box": box
                        })
            except Exception as e_data:
                print(f"[OCR] Tesseract image_to_data failed: {e_data}. Using line splitting for fallback blocks.")
                blocks = [{"text": line.strip(), "confidence": 0.8, "box": []} for line in raw_text.split("\n") if line.strip()]

            print("[OCR] Tesseract scanned successfully.")
            return {
                "success": True,
                "raw_text": raw_text,
                "engine": "Tesseract",
                "blocks": blocks
            }
        except ImportError as ie:
            print(f"[OCR] pytesseract library not available: {ie}")
            raise Exception("pytesseract library not installed")
        except Exception as e:
            print(f"[OCR] Tesseract failed: {e}")
            raise Exception(f"Tesseract failed: {str(e)}")
