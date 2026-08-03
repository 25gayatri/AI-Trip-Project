'use client';

import React, { useState, useRef, useEffect } from 'react';
import { 
  Upload, FileText, Loader2, Sparkles, CheckCircle2, AlertCircle, X,
  Mic, Square, Play, Pause, Trash2, Calendar, Tag, Users,
  CheckSquare, Check, RefreshCw
} from 'lucide-react';
import { api } from '../services/api';
import { Member } from '../types';

interface ReceiptScannerProps {
  tripId: string;
  members: Member[];
  onScanComplete?: (scannedData: any) => void;
  onExpenseAdded?: () => Promise<void>;
  onClose: () => void;
}

const CATEGORIES = [
  'Hotel', 'Food', 'Transportation', 'Fuel', 'Shopping', 
  'Activities', 'Tickets', 'Medical', 'Emergency', 'Other'
];

export default function ReceiptScanner({ 
  tripId, 
  members, 
  onScanComplete, 
  onExpenseAdded, 
  onClose 
}: ReceiptScannerProps) {
  // Navigation State
  const [step, setStep] = useState<'upload' | 'scanning' | 'review'>('upload');
  
  // File state
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPdf, setIsPdf] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  
  // Voice Recording state
  const [recording, setRecording] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [voiceDuration, setVoiceDuration] = useState(0);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceTranscribing, setVoiceTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const voiceTimerRef = useRef<any>(null);
  
  // Audio playback state
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [playingAudio, setPlayingAudio] = useState(false);
  const audioPlaybackRef = useRef<HTMLAudioElement | null>(null);

  // Scanning state
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [debugTab, setDebugTab] = useState<'images' | 'reasons' | 'raw_ocr' | 'gemini_raw' | 'parsed_json' | 'blocks'>('reasons');
  const [rawOcrOpen, setRawOcrOpen] = useState(false);
  
  const isLocalhost = typeof window !== 'undefined' && 
    (window.location.hostname === 'localhost' || 
     window.location.hostname === '127.0.0.1' || 
     window.location.port !== '');

  // Form Fields
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState('Food');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [time, setTime] = useState('');
  const [tax, setTax] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Split States
  const [payerId, setPayerId] = useState('');
  const [splitType, setSplitType] = useState<'Equal' | 'Percentage' | 'Custom'>('Equal');
  const [participantChecked, setParticipantChecked] = useState<Record<string, boolean>>({});
  const [customShares, setCustomShares] = useState<Record<string, string>>({}); // member_id -> amount_string
  const [percentageShares, setPercentageShares] = useState<Record<string, string>>({}); // member_id -> percentage_string
  const [validationError, setValidationError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialize participants on load
  useEffect(() => {
    if (members.length > 0) {
      // Default to checking everyone
      const initialChecked: Record<string, boolean> = {};
      members.forEach(m => {
        initialChecked[m.id] = true;
      });
      setParticipantChecked(initialChecked);
      
      // Default payer to first member
      setPayerId(members[0].id);
    }
  }, [members]);

  // Voice timer effect
  useEffect(() => {
    if (recording) {
      voiceTimerRef.current = setInterval(() => {
        setVoiceDuration(prev => prev + 1);
      }, 1000);
    } else {
      if (voiceTimerRef.current) {
        clearInterval(voiceTimerRef.current);
      }
    }
    return () => {
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    };
  }, [recording]);

  // Clean up audio URL on unmount
  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Handle file uploads
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      processFile(selectedFile);
    }
  };

  const processFile = (selectedFile: File) => {
    setError('');
    setFile(selectedFile);
    setResult(null);
    
    if (selectedFile.type === 'application/pdf') {
      setIsPdf(true);
      setPreviewUrl(null);
    } else if (selectedFile.type.startsWith('image/')) {
      setIsPdf(false);
      setPreviewUrl(URL.createObjectURL(selectedFile));
    } else {
      setError('Please upload a valid receipt file (PNG, JPG, PDF).');
      setFile(null);
      setPreviewUrl(null);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  // Voice recorder handlers
  const startRecording = async () => {
    setError('');
    setVoiceBlob(null);
    setVoiceDuration(0);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }

    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = audioStream;
      const mediaRecorder = new MediaRecorder(audioStream, { mimeType: 'audio/webm' });
      const chunks: Blob[] = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        setVoiceBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
      };

      mediaRecorder.start();
      mediaRecorderRef.current = mediaRecorder;
      setRecording(true);
    } catch (err) {
      console.error(err);
      setError("Microphone access denied. Please enable mic permissions.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
    }
    setRecording(false);
  };

  const deleteVoiceRecording = () => {
    setVoiceBlob(null);
    setVoiceDuration(0);
    setVoiceTranscript('');
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
  };

  const toggleAudioPlayback = () => {
    if (!audioPlaybackRef.current) return;
    if (playingAudio) {
      audioPlaybackRef.current.pause();
      setPlayingAudio(false);
    } else {
      audioPlaybackRef.current.play();
      setPlayingAudio(true);
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Perform receipt scan and AI parsing
  const startScan = async () => {
    if (!file) return;
    setScanning(true);
    setStep('scanning');
    setError('');

    try {
      let transcript = '';
      
      // 1. If voice blob exists, transcribe it first
      if (voiceBlob) {
        setVoiceTranscribing(true);
        try {
          const transResult = await api.uploadVoiceRecording(tripId, voiceBlob);
          transcript = transResult.transcript;
          setVoiceTranscript(transcript);
        } catch (transErr: any) {
          console.error("Audio transcription failed:", transErr);
          setError("Failed to transcribe audio note, but proceeding with OCR only.");
        } finally {
          setVoiceTranscribing(false);
        }
      }

      // 2. Perform receipt scan (sending optional transcript form data)
      const scannedResult = await api.scanReceipt(tripId, file, transcript);
      setResult(scannedResult);
      
      // 3. Populate form fields
      setMerchant(scannedResult.merchant_name || '');
      setAmount(scannedResult.amount ? String(scannedResult.amount) : '');
      setDate(scannedResult.date || new Date().toISOString().split('T')[0]);
      setNotes(`Processed via OCR (${scannedResult.engine || 'AI Engine'})` + (scannedResult.invoice_number ? `. Inv #: ${scannedResult.invoice_number}` : ''));
      setInvoiceNumber(scannedResult.invoice_number || '');
      setTime(scannedResult.time || '');
      setTax(scannedResult.tax ? String(scannedResult.tax) : '');
      setCurrency(scannedResult.currency || 'INR');
      setPaymentMethod(scannedResult.payment_method || '');
      
      const matchedCategory = CATEGORIES.find(c => c.toLowerCase() === (scannedResult.category || '').toLowerCase());
      setCategory(matchedCategory || 'Other');

      // 4. Resolve Payer from voice
      if (scannedResult.payer_name && members.length > 0) {
        const matchedPayer = members.find(m => m.name.toLowerCase() === scannedResult.payer_name.toLowerCase());
        if (matchedPayer) {
          setPayerId(matchedPayer.id);
        }
      }

      // 5. Resolve Participants from voice
      if (scannedResult.participants && scannedResult.participants.length > 0) {
        const nextChecked: Record<string, boolean> = {};
        members.forEach(m => {
          const isParticipant = scannedResult.participants.some(
            (name: string) => name.toLowerCase() === m.name.toLowerCase()
          );
          nextChecked[m.id] = isParticipant;
        });
        setParticipantChecked(nextChecked);
      }

      // 6. Resolve Split Type from voice
      if (scannedResult.split_type) {
        const st = scannedResult.split_type.toLowerCase();
        if (st.includes('percent')) setSplitType('Percentage');
        else if (st.includes('custom')) setSplitType('Custom');
        else setSplitType('Equal');
      }

      setStep('review');
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to process receipt. Please try again.");
      setStep('upload');
    } finally {
      setScanning(false);
    }
  };

  // Split Calculations & Validation
  const checkedMembersCount = Object.values(participantChecked).filter(Boolean).length;
  const billTotal = parseFloat(amount) || 0.0;

  // Auto-calculate split shares
  const getMemberShare = (mId: string): number => {
    if (!participantChecked[mId] || billTotal <= 0) return 0.0;
    
    if (splitType === 'Equal') {
      return checkedMembersCount > 0 ? billTotal / checkedMembersCount : 0.0;
    } else if (splitType === 'Percentage') {
      const pct = parseFloat(percentageShares[mId]) || 0.0;
      return (billTotal * pct) / 100.0;
    } else {
      return parseFloat(customShares[mId]) || 0.0;
    }
  };

  // Run splits sum check
  const validateSplits = (): boolean => {
    setValidationError('');
    
    if (billTotal <= 0) {
      setValidationError("Total amount must be greater than zero.");
      return false;
    }
    
    if (checkedMembersCount === 0) {
      setValidationError("Please select at least one member to share this expense.");
      return false;
    }

    if (splitType === 'Percentage') {
      const totalPct = members
        .filter(m => participantChecked[m.id])
        .reduce((sum, m) => sum + (parseFloat(percentageShares[m.id]) || 0.0), 0.0);
      
      if (Math.abs(totalPct - 100.0) > 0.01) {
        setValidationError(`Percentages must sum up to exactly 100%. Current sum: ${totalPct}%`);
        return false;
      }
    } else if (splitType === 'Custom') {
      const totalCustom = members
        .filter(m => participantChecked[m.id])
        .reduce((sum, m) => sum + (parseFloat(customShares[m.id]) || 0.0), 0.0);
      
      if (Math.abs(totalCustom - billTotal) > 0.05) {
        setValidationError(`Sum of custom shares (₹${totalCustom.toFixed(2)}) must equal total bill (₹${billTotal.toFixed(2)}).`);
        return false;
      }
    }

    return true;
  };

  // Submit Finalized Expense
  const handleSaveExpense = async () => {
    if (!validateSplits()) return;
    setLoading(true);
    setError('');

    try {
      // 1. Construct Payers payload
      const payersPayload = [
        {
          member_id: payerId,
          amount: billTotal
        }
      ];

      // 2. Construct Shares payload
      const sharesPayload = members
        .filter(m => participantChecked[m.id])
        .map(m => ({
          member_id: m.id,
          amount: parseFloat(getMemberShare(m.id).toFixed(2))
        }));

      // Base64 File Promise if preview URL is local (image upload)
      let base64Img: string | undefined = undefined;
      if (file && !isPdf) {
        base64Img = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });
      }

      const expenseData = {
        title: merchant || 'Receipt Import',
        category: category,
        amount: billTotal,
        date: date,
        notes: notes,
        payers: payersPayload,
        shares: sharesPayload,
        receipt_image: base64Img
      };

      await api.createExpense(tripId, expenseData);
      setSuccessMsg("Expense saved and settlements updated!");
      
      if (onExpenseAdded) {
        await onExpenseAdded();
      }

      setTimeout(() => {
        onClose();
      }, 1500);

    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to save group expense.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center space-x-2">
          <AlertCircle className="h-5 w-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center space-x-2">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 animate-bounce" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* STEP 1: Upload Receipt & Voice */}
      {step === 'upload' && (
        <div className="grid md:grid-cols-2 gap-6">
          
          {/* File drag-drop container */}
          <div className="space-y-4">
            <span className="text-xs text-slate-400 font-bold block uppercase tracking-wider">Step 1: Upload Receipt file</span>
            {!file ? (
              <div
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`h-64 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center cursor-pointer transition duration-300 ${
                  dragActive 
                    ? 'border-accent-teal bg-accent-teal-light' 
                    : 'border-white/10 hover:border-accent-teal/40 hover:bg-white/[0.02]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Upload className="h-10 w-10 text-slate-400 mb-4 animate-bounce" />
                <p className="text-sm font-semibold text-slate-200">Drag and drop bill receipt here</p>
                <p className="text-xs text-slate-500 mt-2">Supports JPG, PNG, PDF. Max 10MB</p>
                <button type="button" className="mt-4 px-4 py-2 bg-white/10 border border-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl transition">
                  Choose Invoice file
                </button>
              </div>
            ) : (
              <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-slate-950/40 h-64 flex flex-col items-center justify-center p-4">
                {isPdf ? (
                  <div className="flex flex-col items-center justify-center space-y-3">
                    <FileText className="h-16 w-16 text-emerald-400" />
                    <span className="text-xs text-slate-300 font-semibold text-center truncate max-w-full">{file.name}</span>
                    <span className="text-[10px] text-slate-500">({(file.size / 1024 / 1024).toFixed(2)} MB PDF)</span>
                  </div>
                ) : (
                  <img src={previewUrl || ''} alt="Receipt Preview" className="max-h-full max-w-full object-contain rounded-lg" />
                )}
                <button
                  onClick={() => {
                    setFile(null);
                    setPreviewUrl(null);
                    setIsPdf(false);
                  }}
                  className="absolute top-3 right-3 p-2 bg-black/60 hover:bg-black/80 text-white rounded-full border border-white/10 transition"
                  title="Remove Receipt"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Voice recorder container */}
          <div className="space-y-4 flex flex-col">
            <span className="text-xs text-slate-400 font-bold block uppercase tracking-wider">Step 2: Add Voice Note (Optional)</span>
            
            <div className="flex-1 border border-white/10 rounded-2xl bg-slate-900/30 p-5 flex flex-col justify-between h-64">
              {!voiceBlob ? (
                <div className="flex flex-col items-center justify-center text-center space-y-4 my-auto relative">
                  {recording ? (
                    <>
                      <div className="h-12 w-12 rounded-full bg-red-600/20 border border-red-500 flex items-center justify-center animate-ping absolute" />
                      <button
                        onClick={stopRecording}
                        className="h-12 w-12 rounded-full bg-red-600 border border-red-500 flex items-center justify-center relative z-10 hover:bg-red-500 text-white transition"
                      >
                        <Square className="h-5 w-5 fill-current" />
                      </button>
                      <p className="text-sm text-red-400 font-semibold animate-pulse">Recording... {formatDuration(voiceDuration)}</p>
                      <p className="text-[10px] text-slate-500">Say: &quot;Rahul paid for dinner, split equally between Rahul, Alice, Bob&quot;</p>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={startRecording}
                        className="h-12 w-12 rounded-full bg-slate-800 hover:bg-slate-700 text-accent-teal border border-white/10 flex items-center justify-center transition"
                      >
                        <Mic className="h-5 w-5" />
                      </button>
                      <p className="text-sm text-slate-300 font-medium">Record voice details to pre-fill payer, split style, and members</p>
                      <p className="text-xs text-slate-500">Supports hands-free splits parsing</p>
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-4 my-auto w-full">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950/60 border border-white/5">
                    <div className="flex items-center space-x-3">
                      <button
                        onClick={toggleAudioPlayback}
                        className="h-9 w-9 rounded-full bg-accent-teal hover:bg-accent-teal-hover text-white flex items-center justify-center transition"
                      >
                        {playingAudio ? <Pause className="h-4.5 w-4.5" /> : <Play className="h-4.5 w-4.5 fill-current ml-0.5" />}
                      </button>
                      <div>
                        <span className="text-xs text-slate-300 block font-semibold">Recorded Voice Note</span>
                        <span className="text-[10px] text-slate-500">{formatDuration(voiceDuration)} secs</span>
                      </div>
                    </div>
                    
                    <button
                      onClick={deleteVoiceRecording}
                      className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-xl transition"
                      title="Delete recording"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <audio
                    ref={audioPlaybackRef}
                    src={audioUrl || ''}
                    onEnded={() => setPlayingAudio(false)}
                    className="hidden"
                  />
                  <p className="text-xs text-slate-400 italic text-center">Will be merged with receipt OCR on scan.</p>
                </div>
              )}

              {/* Start Scan Button */}
              <button
                type="button"
                onClick={startScan}
                disabled={!file}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:from-slate-800 disabled:to-slate-800 text-white font-bold rounded-xl flex items-center justify-center space-x-2 shadow-lg shadow-indigo-600/25 transition disabled:opacity-50 mt-auto"
              >
                <Sparkles className="h-4.5 w-4.5 text-accent-teal" />
                <span>Run Intelligent AI OCR Scanner</span>
              </button>
            </div>
          </div>

        </div>
      )}

      {/* STEP 2: Processing / Scanning State */}
      {step === 'scanning' && (
        <div className="flex flex-col items-center justify-center py-12 space-y-6 text-center">
          <div className="relative flex items-center justify-center">
            <div className="h-16 w-16 border-4 border-slate-800 border-t-accent-teal rounded-full animate-spin" />
            <Sparkles className="h-6 w-6 text-accent-teal animate-pulse absolute" />
          </div>
          <div className="space-y-2">
            <h4 className="text-base font-bold text-white">Intelligent Pipeline Working...</h4>
            <p className="text-xs text-slate-400 max-w-sm">
              {voiceTranscribing 
                ? "First, transcribing audio note using OpenAI Whisper..." 
                : "PaddleOCR extracting text and Llama converting to structured JSON..."
              }
            </p>
          </div>
        </div>
      )}

      {/* STEP 3: Smart Review, Confirmation & Split Dialog */}
      {step === 'review' && (
        <div className="grid md:grid-cols-2 gap-8 text-white max-h-[70vh] overflow-y-auto pr-2">
          
          {result?.is_suspicious && (
            <div className="col-span-full bg-red-500/10 border border-red-500/20 text-red-300 rounded-xl p-4 flex items-center space-x-3 text-sm font-semibold mb-2">
              <AlertCircle className="h-5 w-5 text-red-400 shrink-0 animate-pulse" />
              <span>Detected amount appears incorrect. Please review.</span>
            </div>
          )}
          
          {/* Left Column: Details & Document Preview */}
          <div className="space-y-5">
            <div className="flex items-center space-x-2 text-emerald-400 text-xs font-bold uppercase tracking-wider mb-2">
              <Check className="h-4.5 w-4.5 bg-emerald-400/10 border border-emerald-400/20 rounded-full p-0.5" />
              <span>Extracted successfully via {result?.engine || 'Parser'}</span>
            </div>

            {/* Document Thumbnail card */}
            <div className="p-4 rounded-2xl bg-slate-950/40 border border-white/5 flex items-center gap-4">
              {isPdf ? (
                <FileText className="h-12 w-12 text-emerald-400 flex-shrink-0" />
              ) : (
                <img src={previewUrl || ''} alt="Bill Thumbnail" className="h-12 w-12 object-cover rounded-lg border border-white/10 flex-shrink-0" />
              )}
              <div className="truncate">
                <span className="text-[10px] text-slate-500 uppercase font-bold block">Document</span>
                <span className="text-xs text-slate-200 truncate font-semibold block">{file?.name}</span>
              </div>
            </div>

            {/* Voice note transcription card (if present) */}
            {voiceTranscript && (
              <div className="p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/10 text-xs space-y-2">
                <span className="text-[10px] text-indigo-400 uppercase font-extrabold tracking-wider block">Voice Note Instruction</span>
                <p className="text-slate-300 italic">&quot;{voiceTranscript}&quot;</p>
              </div>
            )}

            {/* Form Fields */}
            <div className="space-y-4">
              <div>
                <label className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider mb-1.5 block">Merchant / Title</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-3 text-slate-500"><Tag className="h-4 w-4" /></span>
                  <input
                    type="text"
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    className="w-full py-2.5 pl-10 pr-4 bg-slate-900 border border-white/10 rounded-xl text-sm focus:outline-none focus:border-accent-teal text-white font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider mb-1.5 block">Amount</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500 font-semibold">{currency === 'INR' ? '₹' : currency}</span>
                    <input
                      type="number"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full py-2.5 pl-10 pr-4 bg-slate-900 border border-white/10 rounded-xl text-sm focus:outline-none focus:border-accent-teal text-white font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider mb-1.5 block">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full py-2.5 px-3 bg-slate-900 border border-white/10 rounded-xl text-sm focus:outline-none focus:border-accent-teal text-white font-semibold"
                  >
                    {CATEGORIES.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider mb-1.5 block">Date</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500"><Calendar className="h-4 w-4" /></span>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full py-2.5 pl-10 pr-4 bg-slate-900 border border-white/10 rounded-xl text-sm focus:outline-none focus:border-accent-teal text-white font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider mb-1.5 block">Payment Method</label>
                  <input
                    type="text"
                    value={paymentMethod}
                    placeholder="e.g. UPI, Card, Cash"
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full py-2.5 px-4 bg-slate-900 border border-white/10 rounded-xl text-sm focus:outline-none focus:border-accent-teal text-white font-semibold"
                  />
                </div>
              </div>

              {/* Advanced fields toggle */}
              <button 
                type="button" 
                onClick={() => setShowAdvanced(!showAdvanced)} 
                className="text-xs text-accent-teal hover:underline flex items-center space-x-1"
              >
                <span>{showAdvanced ? 'Hide' : 'Show'} Advanced Receipt Parameters</span>
              </button>

              {showAdvanced && (
                <div className="p-4 rounded-xl bg-slate-950/30 border border-white/5 space-y-4 animate-in fade-in slide-in-from-top-1 duration-200">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[9px] text-slate-500 uppercase font-extrabold tracking-wider block mb-1">Invoice Number</label>
                      <input
                        type="text"
                        value={invoiceNumber}
                        onChange={(e) => setInvoiceNumber(e.target.value)}
                        className="w-full py-2 px-3 bg-slate-900 border border-white/10 rounded-lg text-xs focus:outline-none text-slate-300"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] text-slate-500 uppercase font-extrabold tracking-wider block mb-1">Time</label>
                      <input
                        type="text"
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                        className="w-full py-2 px-3 bg-slate-900 border border-white/10 rounded-lg text-xs focus:outline-none text-slate-300"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[9px] text-slate-500 uppercase font-extrabold tracking-wider block mb-1">Tax / GST</label>
                      <input
                        type="number"
                        value={tax}
                        onChange={(e) => setTax(e.target.value)}
                        className="w-full py-2 px-3 bg-slate-900 border border-white/10 rounded-lg text-xs focus:outline-none text-slate-300"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] text-slate-500 uppercase font-extrabold tracking-wider block mb-1">Currency</label>
                      <input
                        type="text"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="w-full py-2 px-3 bg-slate-900 border border-white/10 rounded-lg text-xs focus:outline-none text-slate-300"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* Right Column: Splits, Payer, Participants and Validation */}
          <div className="space-y-6 flex flex-col justify-between">
            <div className="space-y-5">
              
              {/* PAID BY */}
              <div>
                <label className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider mb-2 block flex items-center space-x-1.5">
                  <Users className="h-3.5 w-3.5 text-accent-teal" />
                  <span>Paid By</span>
                </label>
                <select
                  value={payerId}
                  onChange={(e) => setPayerId(e.target.value)}
                  className="w-full py-2.5 px-3 bg-slate-900 border border-white/10 rounded-xl text-sm focus:outline-none focus:border-accent-teal text-white font-semibold"
                >
                  {members.map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              {/* SPLIT TYPE */}
              <div>
                <label className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider mb-3 block">Split Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Equal', 'Percentage', 'Custom'] as const).map(type => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setSplitType(type)}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold tracking-wide transition ${
                        splitType === type
                          ? 'bg-accent-teal/10 border-accent-teal text-accent-teal shadow-lg shadow-accent-teal/5'
                          : 'bg-slate-900 border-white/5 hover:bg-slate-800 text-slate-300'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              {/* SHARED BY MEMBERS */}
              <div>
                <label className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider mb-2.5 block">Shared By (Participants)</label>
                
                <div className="space-y-2.5 max-h-[30vh] overflow-y-auto pr-1">
                  {members.map(m => {
                    const isChecked = !!participantChecked[m.id];
                    const shareVal = getMemberShare(m.id);
                    
                    return (
                      <div 
                        key={m.id}
                        className={`p-3 rounded-xl border flex items-center justify-between transition duration-200 ${
                          isChecked 
                            ? 'bg-slate-900/60 border-white/10' 
                            : 'bg-slate-950/20 border-white/5 opacity-50'
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          <button
                            type="button"
                            onClick={() => setParticipantChecked(prev => ({ ...prev, [m.id]: !isChecked }))}
                            className={`h-5 w-5 rounded border flex items-center justify-center transition ${
                              isChecked
                                ? 'bg-accent-teal border-accent-teal text-white'
                                : 'border-white/20 text-transparent hover:border-accent-teal/50'
                            }`}
                          >
                            {isChecked && <Check className="h-3.5 w-3.5 text-white" />}
                          </button>
                          <span className="text-sm font-bold text-white">{m.name}</span>
                        </div>

                        {isChecked && (
                          <div className="flex items-center space-x-2">
                            {/* Input fields based on split type */}
                            {splitType === 'Percentage' && (
                              <div className="relative w-20">
                                <input
                                  type="number"
                                  placeholder="%"
                                  value={percentageShares[m.id] || ''}
                                  onChange={(e) => {
                                    setPercentageShares(prev => ({ ...prev, [m.id]: e.target.value }));
                                    setValidationError('');
                                  }}
                                  className="w-full py-1 pl-2 pr-6 bg-slate-950 border border-white/10 rounded text-xs text-right text-white focus:outline-none focus:border-accent-teal"
                                />
                                <span className="absolute right-2 top-1.5 text-[9px] text-slate-500 font-bold">%</span>
                              </div>
                            )}

                            {splitType === 'Custom' && (
                              <div className="relative w-24">
                                <input
                                  type="number"
                                  placeholder="Amount"
                                  value={customShares[m.id] || ''}
                                  onChange={(e) => {
                                    setCustomShares(prev => ({ ...prev, [m.id]: e.target.value }));
                                    setValidationError('');
                                  }}
                                  className="w-full py-1 pl-4 pr-2 bg-slate-950 border border-white/10 rounded text-xs text-right text-white focus:outline-none focus:border-accent-teal"
                                />
                                <span className="absolute left-1.5 top-1.5 text-[9px] text-slate-500 font-bold">₹</span>
                              </div>
                            )}

                            {/* Rendered Share amount */}
                            <span className="text-xs font-bold text-slate-300 pl-2">
                              ₹{shareVal.toFixed(2)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Splits validation status banner */}
              {validationError && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs flex items-center space-x-2">
                  <AlertCircle className="h-4 w-4 flex-shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}
            </div>

            {/* ACTION BUTTONS */}
            <div className="flex gap-4 pt-4 border-t border-white/5 mt-auto">
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="flex-1 py-3 bg-white/5 border border-white/10 hover:bg-white/10 text-white font-bold text-xs rounded-xl transition"
              >
                Re-upload / Back
              </button>
              <button
                type="button"
                onClick={handleSaveExpense}
                disabled={loading}
                className="flex-1 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-2 shadow-lg shadow-emerald-600/25 transition disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving Expense...</span>
                  </>
                ) : (
                  <>
                    <span>Confirm & Save Expense</span>
                  </>
                )}
              </button>
            </div>

          </div>

          {/* STEP 3.5: Interactive OCR & AI Debug Workspace Panel (Requirement 10) */}
          <div className="col-span-full mt-8 bg-slate-950/60 border border-white/10 rounded-2xl p-6 space-y-5 shadow-xl shadow-black/40 backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-white/5 pb-4">
              <div className="flex items-center space-x-2">
                <Sparkles className="h-5 w-5 text-indigo-400" />
                <h3 className="text-sm font-bold text-slate-100 tracking-wide">OCR & AI Debug Workspace</h3>
              </div>
              <div className="flex items-center space-x-3 text-xs">
                <span className="text-slate-400 font-medium">Confidence:</span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 font-extrabold">
                  {result?.confidence_scores?.amount ? `${Math.round(result.confidence_scores.amount * 100)}%` : 'N/A'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 font-bold uppercase tracking-wider text-[10px]">
                  {result?.engine || 'AI Engine'}
                </span>
              </div>
            </div>

            {/* Debug Navigation Tabs */}
            <div className="flex flex-wrap gap-1 border-b border-white/5 pb-2">
              <button
                type="button"
                onClick={() => setDebugTab('images')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold tracking-wide transition ${
                  debugTab === 'images'
                    ? 'bg-white/10 text-indigo-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Image Comparison
              </button>
              <button
                type="button"
                onClick={() => setDebugTab('reasons')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold tracking-wide transition ${
                  debugTab === 'reasons'
                    ? 'bg-white/10 text-indigo-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Selection Logic
              </button>
              <button
                type="button"
                onClick={() => setDebugTab('raw_ocr')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold tracking-wide transition ${
                  debugTab === 'raw_ocr'
                    ? 'bg-white/10 text-indigo-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Raw OCR Text
              </button>
              <button
                type="button"
                onClick={() => setDebugTab('gemini_raw')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold tracking-wide transition ${
                  debugTab === 'gemini_raw'
                    ? 'bg-white/10 text-indigo-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Gemini Vision Output
              </button>
              <button
                type="button"
                onClick={() => setDebugTab('parsed_json')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold tracking-wide transition ${
                  debugTab === 'parsed_json'
                    ? 'bg-white/10 text-indigo-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Parsed JSON
              </button>
              <button
                type="button"
                onClick={() => setDebugTab('blocks')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold tracking-wide transition ${
                  debugTab === 'blocks'
                    ? 'bg-white/10 text-indigo-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                OCR Bounding Blocks ({result?.ocr_blocks?.length || 0})
              </button>
            </div>

            {/* Tab Contents */}
            <div className="bg-slate-950/40 border border-white/5 rounded-xl p-4 max-h-[40vh] overflow-y-auto font-mono text-xs">
              
              {/* Tab 0: Image Comparison */}
              {debugTab === 'images' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-sans text-left">
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-slate-300 block">Original Uploaded Image</span>
                    <div className="border border-white/5 rounded-xl overflow-hidden bg-slate-900/50 flex items-center justify-center p-2 min-h-[250px]">
                      {result?.uploaded_image_base64 ? (
                        <img src={result.uploaded_image_base64} alt="Original Upload" className="max-h-[240px] object-contain rounded-lg" />
                      ) : (
                        <p className="text-slate-500 italic py-8 text-xs">Original image not available in base64</p>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-slate-300 block">Enhanced OCR Image (Shadows Removed & Sharpened)</span>
                    <div className="border border-white/5 rounded-xl overflow-hidden bg-slate-900/50 flex items-center justify-center p-2 min-h-[250px]">
                      {result?.enhanced_image_base64 ? (
                        <img src={result.enhanced_image_base64} alt="Enhanced OCR" className="max-h-[240px] object-contain rounded-lg" />
                      ) : (
                        <p className="text-slate-500 italic py-8 text-xs">Enhanced OCR image not available</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 1: Selection Reasons */}
              {debugTab === 'reasons' && (
                <div className="space-y-4 font-sans text-left">
                  <p className="text-slate-400 text-xs mb-3 italic">Field selection breakdown based on local semantic rules and Gemini Vision merges:</p>
                  <div className="divide-y divide-white/5">
                    {[
                      { field: "Merchant Name", val: result?.merchant_name, reason: result?.selection_reasons?.merchant_name, score: result?.confidence_scores?.merchant_name },
                      { field: "Grand Total Amount", val: result?.amount !== undefined ? `₹${result?.amount}` : undefined, reason: result?.selection_reasons?.amount, score: result?.confidence_scores?.amount },
                      { field: "Invoice Number", val: result?.invoice_number, reason: result?.selection_reasons?.invoice_number, score: result?.confidence_scores?.invoice_number },
                      { field: "Date", val: result?.date, reason: result?.selection_reasons?.date, score: result?.confidence_scores?.date },
                      { field: "Time", val: result?.time, reason: result?.selection_reasons?.time, score: result?.confidence_scores?.time }
                    ].map((item, idx) => (
                      <div key={idx} className="py-3 flex flex-col md:flex-row md:items-start justify-between gap-2">
                        <div className="space-y-1">
                          <span className="text-xs font-bold text-slate-200 block">{item.field}</span>
                          <span className="text-xs text-indigo-300 font-mono block">{item.val || 'Not Found'}</span>
                          <span className="text-xs text-slate-400 italic block">{item.reason || 'N/A'}</span>
                        </div>
                        {item.score !== undefined && (
                          <span className={`text-[10px] px-2 py-0.5 rounded font-extrabold self-start ${
                            item.score > 0.8 ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' : 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
                          }`}>
                            Conf: {Math.round(item.score * 100)}%
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tab 2: Raw OCR */}
              {debugTab === 'raw_ocr' && (
                <pre className="whitespace-pre-wrap text-slate-300 font-mono leading-relaxed select-all text-left">
                  {result?.raw_ocr_text || 'No raw OCR text available.'}
                </pre>
              )}

              {/* Tab 3: Gemini Vision */}
              {debugTab === 'gemini_raw' && (
                <pre className="whitespace-pre-wrap text-slate-300 font-mono leading-relaxed select-all text-left">
                  {result?.gemini_raw_text || 'Gemini Vision was not used or did not return raw text.'}
                </pre>
              )}

              {/* Tab 4: Parsed JSON */}
              {debugTab === 'parsed_json' && (
                <pre className="text-emerald-400 font-mono select-all whitespace-pre text-left">
                  {result?.parsed_json ? JSON.stringify(result.parsed_json, null, 2) : 'No parsed JSON structure available.'}
                </pre>
              )}

              {/* Tab 5: Bounding Blocks */}
              {debugTab === 'blocks' && (
                <div className="space-y-3 text-left">
                  {result?.ocr_blocks && result.ocr_blocks.length > 0 ? (
                    <table className="w-full text-left font-sans text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-white/10 text-slate-400 font-bold">
                          <th className="py-2 px-3">Text Segment</th>
                          <th className="py-2 px-3 text-center">Conf</th>
                          <th className="py-2 px-3">Bounding Box Coordinates</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-slate-300">
                        {result.ocr_blocks.map((b: any, idx: number) => (
                          <tr key={idx} className="hover:bg-white/5 transition">
                            <td className="py-2 px-3 font-semibold text-slate-200">{b.text}</td>
                            <td className="py-2 px-3 text-center">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                b.confidence > 0.8 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-800 text-slate-400'
                              }`}>
                                {Math.round(b.confidence * 100)}%
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono text-[10px] text-slate-400">
                              {b.box && b.box.length > 0 ? JSON.stringify(b.box) : '[]'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-slate-400 italic">No bounding coordinates returned from the active OCR engine.</p>
                  )}
                </div>
              )}

            </div>
          </div>

          {/* Collapsible raw OCR debugger (dev/localhost mode only) */}
          {isLocalhost && result?.ocr_blocks && (
            <div className="col-span-full mt-4 border border-red-500/20 bg-red-500/5 rounded-2xl overflow-hidden text-left">
              <button
                type="button"
                onClick={() => setRawOcrOpen(!rawOcrOpen)}
                className="w-full px-6 py-4 flex items-center justify-between text-xs font-bold text-red-400 bg-red-500/10 hover:bg-red-500/15 transition focus:outline-none"
              >
                <span className="flex items-center space-x-2">
                  <Sparkles className="h-4.5 w-4.5" />
                  <span>[DEV MODE] Raw OCR Text & Coordinates Debugger</span>
                </span>
                <span>{rawOcrOpen ? 'Collapse' : 'Expand'}</span>
              </button>
              
              {rawOcrOpen && (
                <div className="p-6 space-y-4 border-t border-red-500/10 font-mono text-xs text-slate-300 bg-slate-950 max-h-[350px] overflow-y-auto">
                  <p className="text-[10px] text-slate-400 italic font-sans">
                    This panel displays all extracted text blocks alongside their exact bounding box coordinates from PaddleOCR/EasyOCR.
                  </p>
                  <div className="space-y-3">
                    {result.ocr_blocks.map((b: any, idx: number) => (
                      <div key={idx} className="p-3 bg-white/[0.02] border border-white/5 rounded-xl flex flex-col space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-emerald-400 font-semibold">Block {idx}: &quot;{b.text}&quot;</span>
                          <span className="text-[10px] text-slate-500">Conf: {b.confidence ? Math.round(b.confidence * 100) : 0}%</span>
                        </div>
                        {b.box && b.box.length > 0 && (
                          <div className="text-[10px] text-slate-400">
                            Box: {JSON.stringify(b.box)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      )}

    </div>
  );
}
