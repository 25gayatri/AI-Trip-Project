import os
import tempfile
import base64
from typing import Dict, Any, Optional
from sqlalchemy.orm import Session
from backend.app.services.paddleocr_service import PaddleOCRService
from backend.app.services.easyocr_service import EasyOCRService
from backend.app.models.models import OCRReceipt

class OCRService:
    @staticmethod
    def preprocess_image(file_bytes: bytes) -> Dict[str, Any]:
        """
        Improve image preprocessing:
        - Convert to RGB
        - Auto-rotate based on EXIF tag
        - Resize image (2x upscaling)
        - Grayscale
        - Remove shadows
        - Adaptive threshold
        - Increase contrast
        - Sharpen text
        """
        from PIL import Image, ImageEnhance, ImageOps, ImageFilter
        import io
        import numpy as np
        import base64
        
        try:
            print("[OCR Preprocessing] Stage: Loading image from upload bytes...")
            image = Image.open(io.BytesIO(file_bytes))
            
            # 1. Convert to RGB
            if image.mode != "RGB":
                print(f"[OCR Preprocessing] Converting image mode from {image.mode} to RGB")
                image = image.convert("RGB")
                
            # 2. Auto-rotate based on EXIF orientation tag
            try:
                original_size = image.size
                image = ImageOps.exif_transpose(image)
                if image.size != original_size:
                    print(f"[OCR Preprocessing] Auto-rotated image based on EXIF. Size changed from {original_size} to {image.size}")
            except Exception as e_exif:
                print(f"[OCR Preprocessing] EXIF orientation transposition skipped: {e_exif}")
                
            # 3. Resize image (2x upscaling to improve OCR accuracy)
            resample_filter = getattr(Image, "Resampling", None)
            filter_type = resample_filter.LANCZOS if resample_filter else getattr(Image, "LANCZOS", Image.BICUBIC)
            image = image.resize((image.width * 2, image.height * 2), filter_type)
            print(f"[OCR Preprocessing] 2x upscaled image to: {image.size}")
            
            # 4. Grayscale
            print("[OCR Preprocessing] Converting image to grayscale...")
            gray = ImageOps.grayscale(image)
            
            # 5. Remove shadows (uneven illumination normalization)
            print("[OCR Preprocessing] Removing shadows via illumination normalization...")
            gray_arr = np.array(gray, dtype=np.float32)
            bg = gray.filter(ImageFilter.MaxFilter(21)).filter(ImageFilter.GaussianBlur(21))
            bg_arr = np.array(bg, dtype=np.float32)
            bg_arr[bg_arr == 0] = 1.0  # Prevent divide by zero
            shadow_removed_arr = np.clip((gray_arr / bg_arr) * 255.0, 0, 255).astype(np.uint8)
            shadow_removed = Image.fromarray(shadow_removed_arr)
            
            # 6. Adaptive Threshold (local binarization)
            print("[OCR Preprocessing] Appling adaptive local thresholding...")
            local_mean = shadow_removed.filter(ImageFilter.GaussianBlur(radius=15))
            sr_arr = np.array(shadow_removed, dtype=np.float32)
            lm_arr = np.array(local_mean, dtype=np.float32)
            binary_arr = np.where(sr_arr > (lm_arr - 10.0), 255, 0).astype(np.uint8)
            binary_img = Image.fromarray(binary_arr)
            
            # 7. Increase contrast
            print("[OCR Preprocessing] Enhancing contrast...")
            contrast_enhancer = ImageEnhance.Contrast(binary_img)
            contrast_img = contrast_enhancer.enhance(2.5)
            
            # 8. Sharpen text
            print("[OCR Preprocessing] Enhancing sharpness...")
            sharpness_enhancer = ImageEnhance.Sharpness(contrast_img)
            enhanced_img = sharpness_enhancer.enhance(2.5)
            
            # Save preprocessed image to PNG bytes
            out_bytes = io.BytesIO()
            enhanced_img.save(out_bytes, format="PNG")
            preprocessed_bytes = out_bytes.getvalue()
            
            # Create base64 string of enhanced image
            enhanced_base64 = "data:image/png;base64," + base64.b64encode(preprocessed_bytes).decode("utf-8")
            
            print("[OCR Preprocessing] Completed preprocessing successfully.")
            return {
                "preprocessed_bytes": preprocessed_bytes,
                "enhanced_image_base64": enhanced_base64
            }
        except Exception as e:
            import traceback
            print(f"[OCR Preprocessing] Exception during preprocessing: {e}. Falling back to original bytes.")
            traceback.print_exc()
            
            fallback_base64 = "data:image/png;base64," + base64.b64encode(file_bytes).decode("utf-8")
            return {
                "preprocessed_bytes": file_bytes,
                "enhanced_image_base64": fallback_base64
            }

    @staticmethod
    async def process_receipt(db: Session, trip_id: str, file_bytes: bytes, filename: str) -> Dict[str, Any]:
        """
        Scan receipt using PaddleOCR first as primary engine, fallback to EasyOCR, then fallback to Tesseract.
        Supports PDF uploads natively via pypdf text extraction.
        Saves uploaded file to debug_receipt.png and preprocessed file to debug_receipt_enhanced.png.
        """
        import os
        import tempfile
        import io
        import traceback
        from backend.app.services.tesseract_service import TesseractOCRService

        print("\n=== STARTING NEW OCR PROCESSING JOB ===")
        print(f"[OCR Stage 1: Upload Check] File: {filename}, Size: {len(file_bytes)} bytes")

        # 1. Save uploaded file temporarily for manual check/verification
        try:
            debug_path = os.path.abspath("debug_receipt.png")
            with open(debug_path, "wb") as f_debug:
                f_debug.write(file_bytes)
            print(f"[OCR Stage 1: Upload Check] Uploaded file saved locally for debugging: {debug_path}")
        except Exception as e_debug:
            print(f"[OCR Stage 1: Upload Check] Failed to save debug image: {e_debug}")

        raw_text = None
        engine_used = None
        blocks = []
        local_errors = []
        enhanced_image_base64 = None

        # 2. Searchable PDF text extraction
        if filename.lower().endswith(".pdf"):
            print("[OCR Stage 2: Document Processing] Searchable PDF detected. Trying pypdf text extraction...")
            try:
                from pypdf import PdfReader
                reader = PdfReader(io.BytesIO(file_bytes))
                text_list = []
                for idx, page in enumerate(reader.pages):
                    page_text = page.extract_text() or ""
                    print(f"[OCR Stage 2] Extracted {len(page_text)} chars from PDF Page {idx + 1}")
                    text_list.append(page_text)
                pdf_text = "\n".join(text_list).strip()
                if pdf_text:
                    raw_text = pdf_text
                    engine_used = "PDFTextExtractor"
                    blocks = [{"text": line.strip(), "confidence": 1.0, "box": []} for line in raw_text.split("\n") if line.strip()]
                    print(f"[OCR Stage 2] Successful pypdf extraction. Length: {len(raw_text)}")
            except Exception as e_pdf:
                print(f"[OCR Stage 2] pypdf text extraction failed: {e_pdf}")
                traceback.print_exc()

        # 3. Try Local OCR engines (PaddleOCR -> EasyOCR -> Tesseract)
        if not raw_text:
            suffix = os.path.splitext(filename)[1] or ".jpg"
            if suffix.lower() in [".jpg", ".jpeg", ".png", ".webp", ".bmp"]:
                print("[OCR Stage 3: Image Preprocessing] Running PIL preprocessor...")
                preprocess_res = OCRService.preprocess_image(file_bytes)
                preprocessed_bytes = preprocess_res["preprocessed_bytes"]
                enhanced_image_base64 = preprocess_res["enhanced_image_base64"]
                
                # Save enhanced debug image locally
                try:
                    debug_enhanced_path = os.path.abspath("debug_receipt_enhanced.png")
                    with open(debug_enhanced_path, "wb") as f_debug_enh:
                        f_debug_enh.write(preprocessed_bytes)
                    print(f"[OCR Stage 3] Enhanced debug image saved locally: {debug_enhanced_path}")
                except Exception as e_debug_enh:
                    print(f"[OCR Stage 3] Failed to save enhanced debug image: {e_debug_enh}")
                
                with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
                    temp_file.write(preprocessed_bytes)
                    temp_file_path = temp_file.name
                print(f"[OCR Stage 3] Preprocessed image saved to: {temp_file_path}")

                # A. Try PaddleOCR as primary
                try:
                    print("[OCR Stage 4: Local OCR] Running PaddleOCR as primary...")
                    ocr_res = PaddleOCRService.scan_receipt(temp_file_path)
                    raw_text = ocr_res["raw_text"]
                    engine_used = ocr_res["engine"]
                    blocks = ocr_res.get("blocks", [])
                    print(f"[OCR Stage 4] PaddleOCR raw output:\n{raw_text}\n---")
                except Exception as e_paddle:
                    print(f"[OCR Stage 4] PaddleOCR failed: {e_paddle}")
                    local_errors.append(f"PaddleOCR: {str(e_paddle)}")

                    # B. Try EasyOCR as first fallback
                    try:
                        print("[OCR Stage 4: Local OCR] Running EasyOCR fallback...")
                        ocr_res = EasyOCRService.scan_receipt(temp_file_path)
                        raw_text = ocr_res["raw_text"]
                        engine_used = ocr_res["engine"]
                        blocks = ocr_res.get("blocks", [])
                        print(f"[OCR Stage 4] EasyOCR raw output:\n{raw_text}\n---")
                    except Exception as e_easy:
                        print(f"[OCR Stage 4] EasyOCR failed: {e_easy}")
                        local_errors.append(f"EasyOCR: {str(e_easy)}")

                        # C. Try Tesseract as second fallback
                        try:
                            print("[OCR Stage 4: Local OCR] Running Tesseract fallback...")
                            ocr_res = TesseractOCRService.scan_receipt(temp_file_path)
                            raw_text = ocr_res["raw_text"]
                            engine_used = ocr_res["engine"]
                            blocks = ocr_res.get("blocks", [])
                            print(f"[OCR Stage 4] Tesseract raw output:\n{raw_text}\n---")
                        except Exception as e_tess:
                            print(f"[OCR Stage 4] Tesseract failed: {e_tess}")
                            local_errors.append(f"Tesseract: {str(e_tess)}")

                # Cleanup temp file
                try:
                    os.unlink(temp_file_path)
                    print(f"[OCR Stage 4] Cleaned up temp file: {temp_file_path}")
                except Exception as e_clean:
                    print(f"[OCR Stage 4] Temp file cleanup error: {e_clean}")
            else:
                print(f"[OCR Stage 3] PDF or non-image format '{suffix}' bypassing local image OCR.")

        # Calculate average confidence
        avg_confidence = 0.0
        if engine_used == "PDFTextExtractor":
            avg_confidence = 1.0
        elif blocks:
            avg_confidence = sum(b.get("confidence", 0.0) for b in blocks) / len(blocks)
        print(f"[OCR Stage 4] Computed average confidence score: {avg_confidence:.2%}")

        # 4. Fallback to Gemini Multimodal Vision API
        gemini_error = None
        if not raw_text:
            print("[OCR Stage 5: Cloud Fallback] All local OCR engines returned empty or failed. Running Gemini Vision fallback...")
            try:
                from backend.app.services.gemini import GeminiService
                ext = os.path.splitext(filename)[1].lower()
                mime_type = "image/jpeg"
                if ext == ".png":
                    mime_type = "image/png"
                elif ext == ".pdf":
                    mime_type = "application/pdf"
                elif ext == ".webp":
                    mime_type = "image/webp"

                prompt = (
                    "Extract all text from this receipt. Maintain layout and structure. "
                    "List all visible lines of text clearly. Do not omit any merchant names, date, time, total amount, taxes, or items."
                )
                
                import base64
                file_b64 = base64.b64encode(file_bytes).decode("utf-8")

                raw_text = await GeminiService.call_gemini_multimodal_api(
                    prompt=prompt,
                    file_b64=file_b64,
                    mime_type=mime_type,
                    feature_name="OCR_Vision"
                )
                
                # Check for error signature inside Gemini Response
                if "Gemini API key is not configured" in raw_text or '"error"' in raw_text:
                    raise Exception(f"Gemini API Error: {raw_text}")

                engine_used = "Gemini Vision"
                blocks = [{"text": line.strip(), "confidence": 0.95, "box": []} for line in raw_text.split("\n") if line.strip()]
                avg_confidence = 0.95
                print(f"[OCR Stage 5] Gemini Vision raw output:\n{raw_text}\n---")
            except Exception as e_gemini:
                gemini_error = str(e_gemini)
                print(f"[OCR Stage 5] Gemini Vision OCR fallback failed: {e_gemini}")
                traceback.print_exc()

        # 5. Handle complete OCR failure
        if not raw_text:
            err_msg = (
                f"All OCR engines failed. Local attempts errors: {', '.join(local_errors)}. "
                f"Gemini Vision error: {gemini_error}."
            )
            print(f"[OCR Failure] {err_msg}")
            raise Exception(err_msg)

        # Log receipt to the database
        try:
            receipt_log = OCRReceipt(
                trip_id=trip_id,
                file_path=filename,
                raw_text=raw_text[:2000] if raw_text else "", # Truncate raw text to avoid DB overflow
                parsed_data={"engine": engine_used}
            )
            db.add(receipt_log)
            db.commit()
            db.refresh(receipt_log)
            print(f"[OCR Stage 6: Database Logging] Logged successfully. ID: {receipt_log.id}")
        except Exception as e_db:
            print(f"[OCR Stage 6] Database logging error: {e_db}")

        return {
            "raw_text": raw_text,
            "engine": engine_used,
            "blocks": blocks,
            "avg_confidence": avg_confidence,
            "enhanced_image_base64": enhanced_image_base64
        }
