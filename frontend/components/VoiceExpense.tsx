'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Mic, Square, Loader2, Sparkles, AlertCircle, Volume2, CheckCircle2, RotateCcw, FileText, Globe, UserCheck, Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api';

interface VoiceExpenseProps {
  tripId: string;
  onVoiceSuccess: () => Promise<void>;
  onClose: () => void;
}

export default function VoiceExpense({ tripId, onVoiceSuccess, onClose }: VoiceExpenseProps) {
  const [step, setStep] = useState<'record' | 'edit' | 'preview' | 'resolve'>('record');
  const [transcriptText, setTranscriptText] = useState('');
  const [language, setLanguage] = useState('en');
  const [tripMembers, setTripMembers] = useState<any[]>([]);
  const [unresolvedState, setUnresolvedState] = useState<{
    unknown: string[];
    fuzzy: Record<string, { suggestion: string; member_id: string }>;
    parsedData: any;
  } | null>(null);
  const [resolveMappings, setResolveMappings] = useState<Record<string, {
    action: 'add_guest' | 'invite' | 'replace' | 'confirm_fuzzy';
    email?: string;
    phone?: string;
    replace_with_member_id?: string;
  }>>({});
  
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [audioChunks, setAudioChunks] = useState<Blob[]>([]);
  const chunksRef = useRef<Blob[]>([]);
  const [duration, setDuration] = useState(0);
  const timerRef = useRef<any>(null);

  // Parsed Preview States
  const [parsedData, setParsedData] = useState<any>(null);
  const [warnings, setWarnings] = useState<string>('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Audio Visualizer states
  const [visuals, setVisuals] = useState<number[]>([10, 10, 10, 10, 10, 10, 10, 10, 10, 10]);
  const animationRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);

  useEffect(() => {
    const fetchMembers = async () => {
      try {
        const { members } = await api.getTrip(tripId);
        setTripMembers(members || []);
      } catch (err) {
        console.error("Failed to fetch trip members:", err);
      }
    };
    fetchMembers();
    return () => {
      stopRecordingSession();
    };
  }, [tripId]);

  const startRecording = async () => {
    setError('');
    setSuccessMsg('');
    setAudioChunks([]);
    setDuration(0);
    console.log("[Voice Pipeline] Recording Started");

    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setStream(audioStream);

      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const analyser = audioContext.createAnalyser();
      const source = audioContext.createMediaStreamSource(audioStream);
      source.connect(analyser);
      analyser.fftSize = 64;
      
      audioContextRef.current = audioContext;
      analyserRef.current = analyser;

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      
      const updateVisualizer = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        
        const heights: number[] = [];
        const step = Math.floor(bufferLength / 12);
        for (let i = 0; i < 12; i++) {
          const val = dataArray[i * step] || 0;
          heights.push(Math.max(10, Math.floor((val / 255) * 60)));
        }
        setVisuals(heights);
        animationRef.current = requestAnimationFrame(updateVisualizer);
      };
      
      updateVisualizer();

      const options = { mimeType: 'audio/webm' };
      const recorder = new MediaRecorder(audioStream, options);
      
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
          setAudioChunks((prev) => [...prev, event.data]);
        }
      };

      recorder.start(250);
      setMediaRecorder(recorder);
      setRecording(true);

      timerRef.current = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);

    } catch (err: any) {
      console.error(err);
      setError("Microphone access denied. Please grant microphone permissions.");
    }
  };

  const stopRecordingSession = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
    
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }

    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
    }

    setRecording(false);
  };

  const stopAndSubmit = async () => {
    if (!mediaRecorder || mediaRecorder.state === 'inactive') return;
    
    setLoading(true);
    setError('');

    mediaRecorder.onstop = async () => {
      try {
        const collectedChunks = chunksRef.current;
        if (collectedChunks.length === 0) {
          setError("No audio recorded. Please try again.");
          setLoading(false);
          return;
        }

        const audioBlob = new Blob(collectedChunks, { type: 'audio/webm' });
        console.log("[Voice Pipeline] Audio Uploading...", audioBlob.size);
        const result = await api.uploadVoiceRecording(tripId, audioBlob);
        console.log("[Voice Pipeline] Audio Uploaded successfully");
        
        setTranscriptText(result.transcript);
        setStep('edit');
      } catch (err: any) {
        console.error(err);
        let friendlyMessage = "Failed to transcribe voice expense. Please try again.";
        if (err.message) {
          const detailMatch = err.message.match(/Detail:\s*(.*)/);
          if (detailMatch && detailMatch[1]) {
            friendlyMessage = detailMatch[1];
          } else {
            friendlyMessage = err.message;
          }
        }
        setError(friendlyMessage);
      } finally {
        setLoading(false);
      }

      if (stream) {
        stream.getTracks().forEach(track => track.stop());
        setStream(null);
      }
    };

    if (timerRef.current) clearInterval(timerRef.current);
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    mediaRecorder.stop();
    setRecording(false);
  };

  const handleParseTranscript = async () => {
    if (!transcriptText.trim()) {
      setError("Transcript cannot be empty.");
      return;
    }
    setLoading(true);
    setError('');
    setWarnings('');
    setValidationErrors([]);
    try {
      console.log(`[Voice Pipeline] Parsing transcript: "${transcriptText}"`);
      const result = await api.parseVoiceTranscript(tripId, transcriptText);
      console.log("[Voice Pipeline] Parse response status:", result.status);

      if (result.status === 'validation_warning') {
        setWarnings(result.warning || '');
        setValidationErrors(result.errors || []);
      }

      setParsedData(result.parsed_data || {
        title: 'Voice Expense',
        amount: 0.0,
        category: 'Other',
        payers: [],
        participants: [],
        description: ''
      });
      setStep('preview');
    } catch (err: any) {
      console.error(err);
      let friendlyMessage = "Failed to parse transcript. Check names or try again.";
      if (err.message) {
        const detailMatch = err.message.match(/Detail:\s*(.*)/);
        if (detailMatch && detailMatch[1]) {
          friendlyMessage = detailMatch[1];
        } else {
          friendlyMessage = err.message;
        }
      }
      setError(friendlyMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveParsedExpense = async (mappingsToSubmit?: Record<string, any>) => {
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      console.log("[Voice Pipeline] Saving parsed data:", parsedData, mappingsToSubmit);
      const result = await api.processVoiceTranscript(tripId, transcriptText, mappingsToSubmit, parsedData);
      
      if (result && result.status === 'unresolved_members') {
        setUnresolvedState({
          unknown: result.unknown || [],
          fuzzy: result.fuzzy || {},
          parsedData: result.parsed_data || {}
        });
        
        const initialMappings: Record<string, any> = {};
        (result.unknown || []).forEach((name: string) => {
          initialMappings[name] = { action: 'add_guest' };
        });
        Object.entries(result.fuzzy || {}).forEach(([name, details]: any) => {
          initialMappings[name] = { 
            action: 'confirm_fuzzy', 
            replace_with_member_id: details.member_id 
          };
        });
        setResolveMappings(initialMappings);
        setStep('resolve');
      } else if (result && result.status === 'validation_warning') {
        setWarnings(result.warning || '');
        setValidationErrors(result.errors || []);
        setParsedData(result.parsed_data || parsedData);
      } else {
        setSuccessMsg(`Successfully created expense "${result.title}" of ₹${result.amount.toLocaleString()}!`);
        await onVoiceSuccess();
        setTimeout(() => {
          onClose();
        }, 2000);
      }
    } catch (err: any) {
      console.error(err);
      let friendlyMessage = "Failed to save voice expense.";
      if (err.message) {
        const detailMatch = err.message.match(/Detail:\s*(.*)/);
        if (detailMatch && detailMatch[1]) {
          friendlyMessage = detailMatch[1];
        } else {
          friendlyMessage = err.message;
        }
      }
      setError(friendlyMessage);
    } finally {
      setLoading(false);
    }
  };

  const adjustTotalToPayers = () => {
    if (!parsedData) return;
    const sumPayers = parsedData.payers.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
    setParsedData({
      ...parsedData,
      amount: sumPayers
    });
    setWarnings('');
  };

  const adjustPayersToTotal = () => {
    if (!parsedData || parsedData.payers.length === 0) return;
    const total = Number(parsedData.amount || 0);
    const count = parsedData.payers.length;
    const share = Math.round((total / count) * 100) / 100;
    const updatedPayers = parsedData.payers.map((p: any, idx: number) => ({
      ...p,
      amount: idx === 0 ? Math.round((total - (share * (count - 1))) * 100) / 100 : share
    }));
    setParsedData({
      ...parsedData,
      payers: updatedPayers
    });
    setWarnings('');
  };

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remaining = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remaining.toString().padStart(2, '0')}`;
  };

  const addPayerItem = () => {
    setParsedData({
      ...parsedData,
      payers: [...parsedData.payers, { name: tripMembers[0]?.name || 'Rahul Sharma', amount: 0.0 }]
    });
  };

  const deletePayerItem = (idx: number) => {
    const updated = [...parsedData.payers];
    updated.splice(idx, 1);
    setParsedData({ ...parsedData, payers: updated });
  };

  const addParticipantItem = () => {
    setParsedData({
      ...parsedData,
      participants: [...parsedData.participants, { name: tripMembers[0]?.name || 'Rahul Sharma', amount: 0.0 }]
    });
  };

  const deleteParticipantItem = (idx: number) => {
    const updated = [...parsedData.participants];
    updated.splice(idx, 1);
    setParsedData({ ...parsedData, participants: updated });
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
          <CheckCircle2 className="h-5 w-5 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {step === 'record' ? (
        <div className="glass p-8 rounded-3xl border border-white/5 flex flex-col items-center justify-center space-y-6">
          {recording ? (
            <div className="flex items-center justify-center space-x-1.5 h-16 w-full">
              {visuals.map((h, i) => (
                <div
                  key={i}
                  style={{ height: `${h}px` }}
                  className="w-1.5 rounded-full bg-accent-teal transition-all duration-150"
                />
              ))}
            </div>
          ) : (
            <div className="h-16 flex items-center justify-center">
              <Volume2 className="h-8 w-8 text-slate-500" />
            </div>
          )}

          <div className="text-center">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center justify-center gap-2">
              <Mic className="h-4 w-4 text-accent-teal" />
              {recording ? "Recording Expense Audio..." : "Speech Recognition Helper"}
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm">
              {recording 
                ? `Duration: ${formatTime(duration)}`
                : "State who paid, the amount, and what it was for. Example: 'Rahul and Amit spent 3000 at hotel. Rahul spent 2000. Amit spent 1000.'"
              }
            </p>
          </div>

          {!recording && (
            <div className="flex items-center gap-2 text-xs bg-slate-900 border border-white/5 rounded-lg px-3 py-1.5 text-slate-400">
              <Globe className="h-3.5 w-3.5 text-slate-500" />
              <span>Language:</span>
              <select 
                value={language} 
                onChange={(e) => setLanguage(e.target.value)} 
                className="bg-transparent border-none text-white focus:outline-none cursor-pointer"
              >
                <option value="en" className="bg-slate-950">English</option>
                <option value="es" className="bg-slate-950">Español</option>
                <option value="fr" className="bg-slate-950">Français</option>
                <option value="de" className="bg-slate-950">Deutsch</option>
                <option value="hi" className="bg-slate-950">Hindi (हिन्दी)</option>
              </select>
            </div>
          )}

          <div className="flex justify-center items-center gap-4 w-full">
            {!recording ? (
              <button
                type="button"
                onClick={startRecording}
                disabled={loading || !!successMsg}
                className="p-5 rounded-full bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/20 transition disabled:opacity-50"
                title="Start Recording"
              >
                <Mic className="h-6 w-6" />
              </button>
            ) : (
              <button
                type="button"
                onClick={stopAndSubmit}
                disabled={loading}
                className="p-5 rounded-full bg-white text-black shadow-lg hover:bg-slate-200 transition"
                title="Stop and Save"
              >
                <Square className="h-6 w-6" />
              </button>
            )}
          </div>

          {loading && (
            <div className="flex items-center space-x-2 text-xs text-slate-400 font-medium">
              <Loader2 className="h-4 w-4 animate-spin text-accent-teal" />
              <span className="animate-pulse">Transcribing voice recording (Whisper)...</span>
            </div>
          )}
        </div>
      ) : step === 'edit' ? (
        <div className="glass p-6 rounded-3xl border border-white/5 flex flex-col space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white uppercase tracking-wider">
            <FileText className="h-4 w-4 text-accent-teal" />
            <span>Verify & Edit Transcript</span>
          </div>
          
          <p className="text-xs text-slate-400">
            We transcribed your speech below. Feel free to edit the text before sending it to the parser.
          </p>

          <textarea
            value={transcriptText}
            onChange={(e) => setTranscriptText(e.target.value)}
            rows={4}
            className="w-full bg-slate-950/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-accent-teal/50 resize-none font-medium leading-relaxed"
            placeholder="Edit the transcription here..."
          />

          <div className="flex items-center gap-3 justify-between">
            <button
              type="button"
              onClick={() => {
                setStep('record');
                setTranscriptText('');
                setError('');
              }}
              disabled={loading}
              className="flex items-center gap-1.5 px-4 py-2 border border-white/5 hover:bg-slate-900 text-slate-400 hover:text-white text-xs font-bold rounded-lg transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Re-record</span>
            </button>

            <button
              type="button"
              onClick={handleParseTranscript}
              disabled={loading || !!successMsg}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-accent-teal text-slate-950 hover:bg-opacity-90 font-bold rounded-lg text-xs transition disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Parsing Speech...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Parse & Preview</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : step === 'preview' ? (
        <div className="glass p-6 rounded-3xl border border-white/5 space-y-6">
          <div className="flex items-center gap-2 text-sm font-bold text-white uppercase tracking-wider">
            <FileText className="h-4 w-4 text-accent-teal" />
            <span>Extracted Bill Preview</span>
          </div>

          {/* Validation Warnings & Errors Banner */}
          {validationErrors.length > 0 && (
            <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs space-y-1.5">
              <span className="font-bold uppercase tracking-wider block">Issues Detected:</span>
              <ul className="list-disc pl-4 space-y-1">
                {validationErrors.map((err, idx) => <li key={idx}>{err}</li>)}
              </ul>
            </div>
          )}

          {warnings && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs space-y-3">
              <div className="flex items-start space-x-2">
                <AlertCircle className="h-4 w-4 text-amber-400 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="font-bold uppercase block mb-0.5">Amount Discrepancy:</span>
                  <p>{warnings}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={adjustTotalToPayers}
                  className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/20 text-amber-200 font-bold rounded-lg text-[10px]"
                >
                  Adjust Total to match Payer Sum
                </button>
                <button
                  type="button"
                  onClick={adjustPayersToTotal}
                  className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/20 text-amber-200 font-bold rounded-lg text-[10px]"
                >
                  Divide Total evenly among Payers
                </button>
              </div>
            </div>
          )}

          {/* Edit preview form */}
          {parsedData && (
            <div className="space-y-4 text-white text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Expense Title</label>
                  <input
                    type="text"
                    value={parsedData.title || ''}
                    onChange={(e) => setParsedData({ ...parsedData, title: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal transition"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Category</label>
                  <select
                    value={parsedData.category || 'Other'}
                    onChange={(e) => setParsedData({ ...parsedData, category: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal transition"
                  >
                    {['Hotel', 'Food', 'Transportation', 'Fuel', 'Shopping', 'Activities', 'Tickets', 'Medical', 'Emergency', 'Other'].map(cat => (
                      <option key={cat} value={cat} className="bg-slate-950">{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Total Bill Amount</label>
                  <input
                    type="number"
                    value={parsedData.amount || ''}
                    onChange={(e) => setParsedData({ ...parsedData, amount: parseFloat(e.target.value) || 0.0 })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal transition font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Description / Notes</label>
                  <input
                    type="text"
                    value={parsedData.description || ''}
                    onChange={(e) => setParsedData({ ...parsedData, description: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal transition"
                    placeholder="Optional notes"
                  />
                </div>
              </div>

              {/* Payers Segment */}
              <div className="space-y-3 pt-3 border-t border-white/5">
                <div className="flex justify-between items-center">
                  <label className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Payers List</label>
                  <button
                    type="button"
                    onClick={addPayerItem}
                    className="text-[10px] text-emerald-400 font-bold flex items-center space-x-1 hover:text-emerald-300"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Payer</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {parsedData.payers?.map((p: any, idx: number) => (
                    <div key={idx} className="flex items-center gap-3">
                      <select
                        value={p.name}
                        onChange={(e) => {
                          const updated = [...parsedData.payers];
                          updated[idx].name = e.target.value;
                          setParsedData({ ...parsedData, payers: updated });
                        }}
                        className="flex-grow px-3 py-2 rounded-xl bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal text-xs"
                      >
                        {tripMembers.map(m => (
                          <option key={m.id} value={m.name} className="bg-slate-950">{m.name}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        placeholder="Amount"
                        value={p.amount || ''}
                        onChange={(e) => {
                          const updated = [...parsedData.payers];
                          updated[idx].amount = parseFloat(e.target.value) || 0.0;
                          setParsedData({ ...parsedData, payers: updated });
                        }}
                        className="w-24 px-3 py-2 rounded-xl bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => deletePayerItem(idx)}
                        className="p-2 text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {(!parsedData.payers || parsedData.payers.length === 0) && (
                    <p className="text-[10px] text-slate-500 italic">No payers. Will default to you.</p>
                  )}
                </div>
              </div>

              {/* Participants Segment */}
              <div className="space-y-3 pt-3 border-t border-white/5">
                <div className="flex justify-between items-center">
                  <label className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Shared By (Participants)</label>
                  <button
                    type="button"
                    onClick={addParticipantItem}
                    className="text-[10px] text-emerald-400 font-bold flex items-center space-x-1 hover:text-emerald-300"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Traveler</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {parsedData.participants?.map((part: any, idx: number) => (
                    <div key={idx} className="flex items-center gap-3">
                      <select
                        value={part.name}
                        onChange={(e) => {
                          const updated = [...parsedData.participants];
                          updated[idx].name = e.target.value;
                          setParsedData({ ...parsedData, participants: updated });
                        }}
                        className="flex-grow px-3 py-2 rounded-xl bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal text-xs"
                      >
                        {tripMembers.map(m => (
                          <option key={m.id} value={m.name} className="bg-slate-950">{m.name}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        placeholder="Share"
                        value={part.amount || ''}
                        onChange={(e) => {
                          const updated = [...parsedData.participants];
                          updated[idx].amount = parseFloat(e.target.value) || 0.0;
                          setParsedData({ ...parsedData, participants: updated });
                        }}
                        className="w-24 px-3 py-2 rounded-xl bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => deleteParticipantItem(idx)}
                        className="p-2 text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {(!parsedData.participants || parsedData.participants.length === 0) && (
                    <p className="text-[10px] text-slate-500 italic">No participants. Will split equally among all trip group members.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 justify-between pt-4 border-t border-white/5">
            <button
              type="button"
              onClick={() => {
                setStep('edit');
                setError('');
              }}
              disabled={loading}
              className="px-4 py-2 border border-white/5 hover:bg-slate-900 text-slate-400 hover:text-white text-xs font-bold rounded-lg transition"
            >
              Back to Transcript
            </button>

            <button
              type="button"
              onClick={() => handleSaveParsedExpense(resolveMappings)}
              disabled={loading || !!successMsg}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-accent-teal text-slate-950 hover:bg-opacity-90 font-bold rounded-lg text-xs transition disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Save Expense</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="glass p-6 rounded-3xl border border-white/5 flex flex-col space-y-6">
          <div className="flex items-center gap-2 text-sm font-bold text-white uppercase tracking-wider">
            <Sparkles className="h-4 w-4 text-amber-400 animate-pulse" />
            <span>Resolve Trip Members</span>
          </div>

          <p className="text-xs text-slate-400">
            Some names mentioned in your voice entry do not match the travelers in this trip. Please resolve them below:
          </p>

          <div className="space-y-6 divide-y divide-white/5 max-h-[45vh] overflow-y-auto pr-2">
            {unresolvedState?.fuzzy && Object.entries(unresolvedState.fuzzy).map(([name, details]: any) => {
              const currentAction = resolveMappings[name]?.action;
              return (
                <div key={name} className="pt-4 first:pt-0 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-200">
                      Did you mean &quot;<strong className="text-white">{details.suggestion}</strong>&quot; for &quot;<strong className="text-accent-teal">{name}</strong>&quot;?
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setResolveMappings(prev => ({
                          ...prev,
                          [name]: { action: 'confirm_fuzzy', replace_with_member_id: details.member_id }
                        }));
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition border ${
                        currentAction === 'confirm_fuzzy'
                          ? 'bg-accent-teal text-slate-950 border-accent-teal'
                          : 'bg-slate-900 text-slate-400 border-white/5 hover:text-white'
                      }`}
                    >
                      Yes, select {details.suggestion}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setResolveMappings(prev => ({
                          ...prev,
                          [name]: { action: 'add_guest' }
                        }));
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition border ${
                        currentAction === 'add_guest'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-900 text-slate-400 border-white/5 hover:text-white'
                      }`}
                    >
                      No, add as Guest
                    </button>
                  </div>
                </div>
              );
            })}

            {unresolvedState?.unknown && unresolvedState.unknown.map((name) => {
              const currentMapping = resolveMappings[name] || { action: 'add_guest' };
              
              return (
                <div key={name} className="pt-4 first:pt-0 space-y-3">
                  <div>
                    <span className="text-sm font-semibold text-slate-200">
                      Who is &quot;<strong className="text-red-400">{name}</strong>&quot;?
                    </span>
                    <span className="text-[10px] text-slate-500 block mt-0.5">
                      This person was mentioned but is not part of the trip.
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-950/40 p-1.5 rounded-xl border border-white/5">
                    {[
                      { id: 'add_guest', label: 'Add Guest' },
                      { id: 'invite', label: 'Invite User' },
                      { id: 'replace', label: 'Select Existing' }
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setResolveMappings(prev => ({
                            ...prev,
                            [name]: { 
                              action: opt.id as any, 
                              email: prev[name]?.email || '', 
                              phone: prev[name]?.phone || '',
                              replace_with_member_id: prev[name]?.replace_with_member_id || tripMembers[0]?.id || ''
                            }
                          }));
                        }}
                        className={`py-1.5 rounded-lg text-[10px] font-bold transition text-center ${
                          currentMapping.action === opt.id
                            ? 'bg-white text-slate-950 shadow'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {currentMapping.action === 'invite' && (
                    <div className="grid grid-cols-2 gap-3 p-3 bg-slate-950/30 rounded-xl border border-white/5">
                      <div>
                        <label className="block text-[9px] text-slate-400 font-semibold uppercase tracking-wider mb-1">
                          Email Address *
                        </label>
                        <input
                          type="email"
                          placeholder="e.g. user@example.com"
                          value={currentMapping.email || ''}
                          onChange={(e) => {
                            setResolveMappings(prev => ({
                              ...prev,
                              [name]: { ...prev[name], action: 'invite', email: e.target.value }
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/5 text-white placeholder-slate-600 focus:outline-none focus:border-accent-teal text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] text-slate-400 font-semibold uppercase tracking-wider mb-1">
                          Phone (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. +91 99999..."
                          value={currentMapping.phone || ''}
                          onChange={(e) => {
                            setResolveMappings(prev => ({
                              ...prev,
                              [name]: { ...prev[name], action: 'invite', phone: e.target.value }
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/5 text-white placeholder-slate-600 focus:outline-none focus:border-accent-teal text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {currentMapping.action === 'replace' && (
                    <div className="p-3 bg-slate-950/30 rounded-xl border border-white/5">
                      <label className="block text-[9px] text-slate-400 font-semibold uppercase tracking-wider mb-1">
                        Select Existing Member *
                      </label>
                      <select
                        value={currentMapping.replace_with_member_id || ''}
                        onChange={(e) => {
                          setResolveMappings(prev => ({
                            ...prev,
                            [name]: { ...prev[name], action: 'replace', replace_with_member_id: e.target.value }
                          }));
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/5 text-white focus:outline-none focus:border-accent-teal text-xs"
                      >
                        {tripMembers.map(m => (
                          <option key={m.id} value={m.id} className="bg-slate-950">
                            {m.name} ({m.role || 'Guest'})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {currentMapping.action === 'add_guest' && (
                    <div className="p-3 bg-emerald-500/5 rounded-xl border border-emerald-500/10 text-[10px] text-slate-400">
                      Will add &quot;<strong className="text-white">{name}</strong>&quot; as a new guest member to this trip.
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-3 justify-between pt-4 border-t border-white/5">
            <button
              type="button"
              onClick={() => {
                setStep('preview');
                setError('');
              }}
              disabled={loading}
              className="px-4 py-2 border border-white/5 hover:bg-slate-900 text-slate-400 hover:text-white text-xs font-bold rounded-lg transition"
            >
              Back to Preview
            </button>

            <button
              type="button"
              onClick={() => handleSaveParsedExpense(resolveMappings)}
              disabled={loading || !!successMsg}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-accent-teal text-slate-950 hover:bg-opacity-90 font-bold rounded-lg text-xs transition disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Confirm & Save</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 border border-white/5 text-slate-300 font-semibold rounded-xl text-xs transition"
        >
          Close
        </button>
      </div>
    </div>
  );
}
