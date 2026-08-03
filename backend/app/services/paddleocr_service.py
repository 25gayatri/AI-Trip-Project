import os
from typing import Dict, Any

class PaddleOCRService:
    @staticmethod
    def scan_receipt(file_path: str) -> Dict[str, Any]:
        """
        Scan receipt using PaddleOCR.
        If paddleocr is not installed or fails, raises an exception to let the caller fallback.
        """
        try:
            # We import locally so that importing doesn't fail globally if package is not installed
            from paddleocr import PaddleOCR
            print("[OCR] Initializing PaddleOCR...")
            ocr = PaddleOCR(use_angle_cls=True, lang='en')
            print(f"[OCR] Running PaddleOCR on: {file_path}")
            result = ocr.ocr(file_path)
            
            lines = []
            blocks = []
            if result and result[0]:
                for line in result[0]:
                    text = line[1][0]
                    confidence = float(line[1][1])
                    box = [[float(pt[0]), float(pt[1])] for pt in line[0]]
                    lines.append(text)
                    blocks.append({
                        "text": text,
                        "confidence": confidence,
                        "box": box
                    })
            
            if not lines:
                raise Exception("No text detected by PaddleOCR")
                
            raw_text = "\n".join(lines)
            print("[OCR] PaddleOCR scanned successfully.")
            return {
                "success": True,
                "raw_text": raw_text,
                "engine": "PaddleOCR",
                "blocks": blocks
            }
        except ImportError as ie:
            print(f"[OCR] PaddleOCR not available (ImportError): {ie}")
            raise Exception("PaddleOCR library not installed")
        except Exception as e:
            print(f"[OCR] PaddleOCR failed during execution: {e}")
            raise Exception(f"PaddleOCR failed: {str(e)}")
