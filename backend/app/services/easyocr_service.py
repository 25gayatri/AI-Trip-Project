import os
from typing import Dict, Any

class EasyOCRService:
    @staticmethod
    def scan_receipt(file_path: str) -> Dict[str, Any]:
        """
        Scan receipt using EasyOCR.
        If easyocr is not installed or fails, raises an exception to let the caller fallback.
        """
        try:
            import easyocr
            print("[OCR] Initializing EasyOCR...")
            # We initialize for English and turn off GPU by default for compatibility
            reader = easyocr.Reader(['en'], gpu=False)
            print(f"[OCR] Running EasyOCR on: {file_path}")
            result = reader.readtext(file_path)
            
            lines = [line[1] for line in result]
            
            if not lines:
                raise Exception("No text detected by EasyOCR")
                
            raw_text = "\n".join(lines)
            
            blocks = []
            for item in result:
                # item format: ([[x1, y1], [x2, y2], [x3, y3], [x4, y4]], text, confidence)
                box = [[float(pt[0]), float(pt[1])] for pt in item[0]]
                blocks.append({
                    "text": item[1],
                    "confidence": float(item[2]),
                    "box": box
                })

            print("[OCR] EasyOCR scanned successfully.")
            return {
                "success": True,
                "raw_text": raw_text,
                "engine": "EasyOCR",
                "blocks": blocks
            }
        except ImportError as ie:
            print(f"[OCR] EasyOCR not available (ImportError): {ie}")
            raise Exception("EasyOCR library not installed")
        except Exception as e:
            print(f"[OCR] EasyOCR failed during execution: {e}")
            raise Exception(f"EasyOCR failed: {str(e)}")
