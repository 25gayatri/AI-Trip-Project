'use client';

import React, { useState, useEffect } from 'react';
import { 
  IndianRupee, Calendar, Tag, FileText, Users, 
  CheckSquare, AlertCircle, Sparkles, AlertTriangle, Percent, List,
  Mic, Square, Loader2
} from 'lucide-react';
import { Member, PayerInput, ShareInput } from '../types';
import { api } from '../services/api';

interface ExpenseFormProps {
  tripId: string;
  members: Member[];
  currency: string;
  onSubmit: (expenseData: {
    title: string;
    category: string;
    amount: number;
    date: string;
    notes: string;
    payers: PayerInput[];
    shares: ShareInput[];
    receipt_image?: string;
  }) => Promise<void>;
  onCancel: () => void;
  initialValues?: {
    title: string;
    amount: number;
    category: string;
    date?: string;
    notes?: string;
    receiptImage?: string;
  };
}

const CATEGORIES = [
  'Hotel', 'Food', 'Transportation', 'Fuel', 'Shopping', 
  'Activities', 'Tickets', 'Medical', 'Emergency', 'Other'
];

type SplitType = 'equally' | 'amount' | 'percentage' | 'individual';

export default function ExpenseForm({ 
  tripId, members, currency, onSubmit, onCancel, initialValues 
}: ExpenseFormProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Food');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [receiptImage, setReceiptImage] = useState<string | undefined>(undefined);
  
  // Custom payers state: { member_id: amount_string }
  const [payerAmounts, setPayerAmounts] = useState<{ [id: string]: string }>({});
  
  // Split type: equally | amount | percentage | individual
  const [splitType, setSplitType] = useState<SplitType>('equally');

  // Shared participants checkbox state (for equal splits)
  const [shareChecked, setShareChecked] = useState<{ [id: string]: boolean }>({});
  
  // Custom amount values: { member_id: amount_string }
  const [shareAmounts, setShareAmounts] = useState<{ [id: string]: string }>({});
  
  // Custom percentage values: { member_id: percentage_string }
  const [sharePercentages, setSharePercentages] = useState<{ [id: string]: string }>({});
  
  // Individual share selection: member_id
  const [individualShareId, setIndividualShareId] = useState<string>('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [categorizing, setCategorizing] = useState(false);

  // Voice Assistant states for Split updates
  const [voiceAssistantActive, setVoiceAssistantActive] = useState(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  
  const streamRef = React.useRef<MediaStream | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);

  const startVoiceSplitRecording = async () => {
    setVoiceError('');
    setVoiceTranscript('');
    chunksRef.current = [];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };
      recorder.start(250);
      recorderRef.current = recorder;
      setVoiceRecording(true);
    } catch (err) {
      console.error(err);
      setVoiceError("Microphone access denied.");
    }
  };

  const stopVoiceSplitRecording = async () => {
    if (!recorderRef.current || recorderRef.current.state === 'inactive') return;
    setVoiceRecording(false);
    
    recorderRef.current.stop();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    setVoiceLoading(true);
    setTimeout(async () => {
      try {
        if (chunksRef.current.length === 0) {
          setVoiceError("No audio captured.");
          setVoiceLoading(false);
          return;
        }
        const audioBlob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const result = await api.uploadVoiceRecording(tripId, audioBlob);
        setVoiceTranscript(result.transcript);
        
        // Now parse the transcript
        const parsed = await api.parseVoiceTranscript(tripId, result.transcript);
        applyParsedSplits(parsed);
      } catch (err: any) {
        console.error(err);
        setVoiceError("Failed to parse voice command: " + (err.message || err));
      } finally {
        setVoiceLoading(false);
      }
    }, 400);
  };

  const applyParsedSplits = (parsed: any) => {
    if (parsed.title && !title) setTitle(parsed.title);
    if (parsed.category) {
      const matchedCat = CATEGORIES.find(c => c.toLowerCase() === parsed.category.toLowerCase());
      if (matchedCat) setCategory(matchedCat);
    }
    if (parsed.amount && (!amount || parseFloat(amount) === 0)) {
      setAmount(parsed.amount.toString());
      handleAmountChange(parsed.amount.toString());
    }

    // Map Payers
    if (parsed.payers && parsed.payers.length > 0) {
      const newPayers: { [id: string]: string } = {};
      members.forEach(m => { newPayers[m.id] = '0'; });
      
      parsed.payers.forEach((p: any) => {
        const m = members.find(member => 
          member.name.toLowerCase() === p.name.toLowerCase() || 
          member.name.toLowerCase().includes(p.name.toLowerCase()) ||
          p.name.toLowerCase().includes(member.name.toLowerCase())
        );
        if (m) {
          newPayers[m.id] = p.amount ? p.amount.toString() : '0';
        }
      });
      setPayerAmounts(newPayers);
    }

    // Map Participants / Shares
    if (parsed.participants && parsed.participants.length > 0) {
      const hasAmounts = parsed.participants.some((p: any) => p.amount && p.amount > 0);
      if (hasAmounts) {
        setSplitType('amount');
        const newShareAmts: { [id: string]: string } = {};
        members.forEach(m => { newShareAmts[m.id] = '0'; });
        parsed.participants.forEach((p: any) => {
          const m = members.find(member => 
            member.name.toLowerCase() === p.name.toLowerCase() ||
            member.name.toLowerCase().includes(p.name.toLowerCase()) ||
            p.name.toLowerCase().includes(member.name.toLowerCase())
          );
          if (m) {
            newShareAmts[m.id] = p.amount ? p.amount.toString() : '0';
          }
        });
        setShareAmounts(newShareAmts);
      } else {
        setSplitType('equally');
        const newShareChecked: { [id: string]: boolean } = {};
        members.forEach(m => { newShareChecked[m.id] = false; });
        parsed.participants.forEach((p: any) => {
          const m = members.find(member => 
            member.name.toLowerCase() === p.name.toLowerCase() ||
            member.name.toLowerCase().includes(p.name.toLowerCase()) ||
            p.name.toLowerCase().includes(member.name.toLowerCase())
          );
          if (m) {
            newShareChecked[m.id] = true;
          }
        });
        setShareChecked(newShareChecked);
      }
    }
  };

  // Initialize payers, shares, and handles initialValues (OCR auto-fill)
  useEffect(() => {
    if (members.length > 0) {
      const initialPayers: { [id: string]: string } = {};
      const initialShares: { [id: string]: boolean } = {};
      const initialShareAmts: { [id: string]: string } = {};
      const initialSharePct: { [id: string]: string } = {};
      
      const defaultAmt = initialValues ? String(initialValues.amount) : amount;
      
      members.forEach((m, idx) => {
        initialPayers[m.id] = idx === 0 ? (defaultAmt || '0') : '0';
        initialShares[m.id] = true;
        initialShareAmts[m.id] = '';
        initialSharePct[m.id] = '';
      });

      setPayerAmounts(initialPayers);
      setShareChecked(initialShares);
      setShareAmounts(initialShareAmts);
      setSharePercentages(initialSharePct);
      setIndividualShareId(members[0].id);
    }
  }, [members]);

  // Load OCR Autofilled data when initialValues prop changes
  useEffect(() => {
    if (initialValues) {
      setTitle(initialValues.title || '');
      setCategory(initialValues.category || 'Food');
      setAmount(String(initialValues.amount) || '');
      if (initialValues.date) setDate(initialValues.date);
      if (initialValues.notes) setNotes(initialValues.notes);
      if (initialValues.receiptImage) setReceiptImage(initialValues.receiptImage);

      // Autofill first payer with the full scanned amount
      if (members.length > 0) {
        setPayerAmounts(prev => {
          const updated = { ...prev };
          members.forEach((m, idx) => {
            updated[m.id] = idx === 0 ? String(initialValues.amount) : '0';
          });
          return updated;
        });
      }
    }
  }, [initialValues, members]);

  // Check duplicates and auto-categorize when relevant fields change/blur
  const handleTitleBlur = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    // 1. Auto-categorization
    setCategorizing(true);
    try {
      const res = await api.categorize(cleanTitle);
      if (res.category && CATEGORIES.includes(res.category)) {
        setCategory(res.category);
      }
    } catch (e) {
      console.error("Auto categorization failed:", e);
    } finally {
      setCategorizing(false);
    }

    // 2. Duplicate checking
    triggerDuplicateCheck(cleanTitle, amount, date);
  };

  const triggerDuplicateCheck = async (t: string, a: string, d: string) => {
    const numAmt = parseFloat(a);
    if (!t.trim() || isNaN(numAmt) || numAmt <= 0 || !d) {
      setDuplicateWarning('');
      return;
    }

    try {
      const res = await api.checkDuplicate(tripId, { title: t, amount: numAmt, date: d });
      if (res.is_duplicate) {
        setDuplicateWarning(res.message || "Warning: A duplicate expense might exist.");
      } else {
        setDuplicateWarning('');
      }
    } catch (e) {
      console.error("Duplicate check failed:", e);
    }
  };

  const handleAmountChange = (val: string) => {
    setAmount(val);
    
    // Auto fill first payer with total amount if there is only one active payer
    if (members.length > 0) {
      const activePayers = Object.entries(payerAmounts).filter(([_, amt]) => parseFloat(amt) > 0);
      if (activePayers.length <= 1) {
        const firstMemberId = members[0].id;
        setPayerAmounts(prev => ({
          ...prev,
          [firstMemberId]: val
        }));
      }
    }

    triggerDuplicateCheck(title, val, date);
  };

  const handleDateChange = (val: string) => {
    setDate(val);
    triggerDuplicateCheck(title, amount, val);
  };

  const handlePayerAmountChange = (memberId: string, val: string) => {
    setPayerAmounts(prev => ({
      ...prev,
      [memberId]: val
    }));
  };

  const toggleShareChecked = (memberId: string) => {
    setShareChecked(prev => ({
      ...prev,
      [memberId]: !prev[memberId]
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const totalAmount = parseFloat(amount);
    if (isNaN(totalAmount) || totalAmount <= 0) {
      setError('Please enter a valid total amount.');
      return;
    }

    if (!title.trim()) {
      setError('Please enter an expense title.');
      return;
    }

    // 1. Validate Payers
    const payersList: PayerInput[] = [];
    let sumPaid = 0;
    
    for (const [memberId, amtStr] of Object.entries(payerAmounts)) {
      const amt = parseFloat(amtStr);
      if (!isNaN(amt) && amt > 0) {
        payersList.push({ member_id: memberId, amount: amt });
        sumPaid += amt;
      }
    }

    if (payersList.length === 0) {
      setError('Please specify who paid for this expense.');
      return;
    }

    const eps = 0.05; // Slightly larger tolerance for rounding
    if (Math.abs(sumPaid - totalAmount) > eps) {
      setError(`Sum of payments (${sumPaid.toFixed(2)}) must equal total amount (${totalAmount.toFixed(2)})`);
      return;
    }

    // 2. Validate and Calculate Shares based on splitType
    const sharesList: ShareInput[] = [];
    
    if (splitType === 'equally') {
      const checkedMembers = Object.entries(shareChecked)
        .filter(([_, checked]) => checked)
        .map(([id]) => id);

      if (checkedMembers.length === 0) {
        setError('Please check at least one participant to share the bill.');
        return;
      }

      const splitAmount = parseFloat((totalAmount / checkedMembers.length).toFixed(2));
      let sumShares = 0;
      
      checkedMembers.forEach((memberId, idx) => {
        let amt = splitAmount;
        if (idx === 0) {
          amt = parseFloat((totalAmount - (splitAmount * (checkedMembers.length - 1))).toFixed(2));
        }
        sumShares += amt;
        sharesList.push({ member_id: memberId, amount: amt });
      });

    } else if (splitType === 'amount') {
      let sumShares = 0;
      for (const [memberId, amtStr] of Object.entries(shareAmounts)) {
        const amt = parseFloat(amtStr);
        if (!isNaN(amt) && amt > 0) {
          sharesList.push({ member_id: memberId, amount: amt });
          sumShares += amt;
        }
      }

      if (sharesList.length === 0) {
        setError('Please specify share amounts for the members.');
        return;
      }

      if (Math.abs(sumShares - totalAmount) > eps) {
        setError(`Sum of custom split shares (${sumShares.toFixed(2)}) must equal total amount (${totalAmount.toFixed(2)})`);
        return;
      }

    } else if (splitType === 'percentage') {
      let totalPercentage = 0;
      
      for (const [memberId, pctStr] of Object.entries(sharePercentages)) {
        const pct = parseFloat(pctStr);
        if (!isNaN(pct) && pct > 0) {
          totalPercentage += pct;
          const amt = parseFloat(((pct / 100) * totalAmount).toFixed(2));
          sharesList.push({ member_id: memberId, amount: amt });
        }
      }

      if (sharesList.length === 0) {
        setError('Please specify share percentages for the members.');
        return;
      }

      if (Math.abs(totalPercentage - 100) > 0.1) {
        setError(`Sum of split percentages must equal 100%. Current sum: ${totalPercentage}%`);
        return;
      }

      // Adjust last item rounding to make sure sum equals totalAmount
      let computedSum = sharesList.reduce((sum, item) => sum + item.amount, 0);
      if (Math.abs(computedSum - totalAmount) > 0.01) {
        sharesList[sharesList.length - 1].amount = parseFloat((sharesList[sharesList.length - 1].amount + (totalAmount - computedSum)).toFixed(2));
      }

    } else if (splitType === 'individual') {
      if (!individualShareId) {
        setError('Please select an individual member.');
        return;
      }
      sharesList.push({ member_id: individualShareId, amount: totalAmount });
    }

    setLoading(true);

    try {
      await onSubmit({
        title,
        category,
        amount: totalAmount,
        date,
        notes,
        payers: payersList,
        shares: sharesList,
        receipt_image: receiptImage
      });
    } catch (err: any) {
      setError(err.message || 'Failed to add expense.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-h-[75vh] overflow-y-auto pr-2 scrollbar-none">
      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center space-x-2">
          <AlertCircle className="h-5 w-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {duplicateWarning && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs flex items-center space-x-2 animate-pulse">
          <AlertTriangle className="h-5 w-5 flex-shrink-0 text-amber-400" />
          <span>{duplicateWarning}</span>
        </div>
      )}

      {/* Voice Assistant Split Helper Banner/Control */}
      <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/10 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Mic className="h-4 w-4 text-blue-400" />
            <span className="text-xs font-bold text-slate-200">Voice Split Assistant</span>
          </div>
          <button
            type="button"
            onClick={() => setVoiceAssistantActive(!voiceAssistantActive)}
            className="text-[10px] text-blue-400 hover:text-blue-300 font-bold transition"
          >
            {voiceAssistantActive ? "Hide Help" : "Use Voice Split"}
          </button>
        </div>

        {voiceAssistantActive && (
          <div className="space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
            <p className="text-[10px] text-slate-400 leading-relaxed">
              Quickly set payers and splits by speaking! Say who paid and how to split.
              <br />
              <strong className="text-slate-300">Examples:</strong>
              <br />
              • &quot;Rahul paid 3000, Amit paid 1200&quot;
              <br />
              • &quot;Rahul paid 4200, shared by everyone&quot;
              <br />
              • &quot;Paid by Rahul, shared by Rahul and Priya&quot;
            </p>

            <div className="flex items-center gap-3">
              {!voiceRecording ? (
                <button
                  type="button"
                  onClick={startVoiceSplitRecording}
                  disabled={voiceLoading}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg text-xs transition flex items-center space-x-1.5"
                >
                  <Mic className="h-3.5 w-3.5 animate-pulse" />
                  <span>Start speaking</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopVoiceSplitRecording}
                  className="px-3.5 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-lg text-xs transition flex items-center space-x-1.5"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Stop and parse</span>
                </button>
              )}

              {voiceLoading && (
                <span className="text-[10px] text-slate-400 flex items-center space-x-1.5">
                  <Loader2 className="h-3 w-3 animate-spin text-blue-400" />
                  <span>Transcribing & splitting...</span>
                </span>
              )}
            </div>

            {voiceError && (
              <p className="text-[10px] text-red-400">{voiceError}</p>
            )}

            {voiceTranscript && (
              <p className="text-[11px] bg-slate-950/60 p-2.5 rounded-lg border border-white/5 text-slate-300">
                <strong className="text-[9px] text-slate-500 block uppercase font-bold tracking-wider mb-1">Captured voice command:</strong>
                &quot;{voiceTranscript}&quot;
              </p>
            )}
          </div>
        )}
      </div>

      {/* Basic Settings */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="md:col-span-2">
          <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
            Expense Title *
          </label>
          <div className="relative">
            <input
              type="text"
              placeholder="e.g. Seafood Dinner, Taxi Ride, Hotel"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleTitleBlur}
              className="w-full px-4 py-3 rounded-xl bg-slate-900/60 border border-white/5 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition text-sm"
            />
            {categorizing && (
              <span className="absolute right-4 top-3 text-[10px] text-accent-teal animate-pulse font-semibold">
                Classifying...
              </span>
            )}
          </div>
        </div>

        <div>
          <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
            Total Amount ({currency}) *
          </label>
          <div className="relative">
            <IndianRupee className="absolute left-4 top-3.5 h-4 w-4 text-slate-500" />
            <input
              type="number"
              placeholder="0.00"
              step="any"
              value={amount}
              onChange={(e) => handleAmountChange(e.target.value)}
              className="w-full pl-12 pr-4 py-3 rounded-xl bg-slate-900/60 border border-white/5 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
            Category
          </label>
          <div className="relative">
            <Tag className="absolute left-4 top-3.5 h-4 w-4 text-slate-500" />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full pl-12 pr-2 py-3 rounded-xl bg-slate-900/60 border border-white/5 text-white focus:outline-none focus:border-blue-500 transition text-sm appearance-none"
            >
              {CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
            Date
          </label>
          <div className="relative">
            <Calendar className="absolute left-4 top-3.5 h-4 w-4 text-slate-500" />
            <input
              type="date"
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full pl-12 pr-4 py-3 rounded-xl bg-slate-900/60 border border-white/5 text-white focus:outline-none focus:border-blue-500 transition text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
            Notes
          </label>
          <div className="relative">
            <FileText className="absolute left-4 top-3.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              placeholder="Notes or description"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full pl-12 pr-4 py-3 rounded-xl bg-slate-900/60 border border-white/5 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition text-sm"
            />
          </div>
        </div>
      </div>

      {/* 1. Payer selector (Multi Payer support) */}
      <div className="border-t border-white/5 pt-4">
        <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center space-x-1.5">
          <Users className="h-4 w-4 text-blue-500" />
          <span>1. Paid By (Who Paid?)</span>
        </h3>
        <div className="space-y-2">
          {members.map(m => (
            <div key={m.id} className="flex justify-between items-center bg-slate-900/40 p-2.5 rounded-xl border border-white/5">
              <span className="text-xs text-slate-200 font-medium">{m.name}</span>
              <div className="flex items-center space-x-2 w-32">
                <span className="text-[10px] text-slate-500">{currency}</span>
                <input
                  type="number"
                  placeholder="0.00"
                  step="any"
                  value={payerAmounts[m.id] || ''}
                  onChange={(e) => handlePayerAmountChange(m.id, e.target.value)}
                  className="w-full px-2 py-1 bg-slate-950 border border-white/10 text-right text-xs text-white rounded focus:outline-none focus:border-blue-500 transition"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Split Type Selector */}
      <div className="border-t border-white/5 pt-4">
        <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center space-x-1.5">
          <Percent className="h-4 w-4 text-emerald-500" />
          <span>2. Split Method</span>
        </h3>
        
        <div className="grid grid-cols-4 gap-2 mb-4">
          {[
            { id: 'equally', label: 'Equally' },
            { id: 'amount', label: 'Amount' },
            { id: 'percentage', label: 'Percent' },
            { id: 'individual', label: 'Single' }
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSplitType(t.id as SplitType)}
              className={`py-2 text-[10px] font-bold rounded-xl border transition ${
                splitType === t.id
                  ? 'bg-emerald-600 border-emerald-500 text-white shadow-md'
                  : 'bg-slate-900/60 border-white/5 text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Equally split details */}
        {splitType === 'equally' && (
          <div className="space-y-3">
            <p className="text-[10px] text-slate-400">Splits equally among selected members.</p>
            <div className="grid grid-cols-2 gap-2.5">
              {members.map(m => {
                const isChecked = !!shareChecked[m.id];
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleShareChecked(m.id)}
                    className={`flex items-center space-x-2 p-2.5 rounded-xl border text-left transition ${
                      isChecked 
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-white font-medium' 
                        : 'bg-slate-900/40 border-transparent text-slate-400 hover:bg-slate-900/60'
                    }`}
                  >
                    <div className={`h-4 w-4 rounded flex items-center justify-center border ${isChecked ? 'bg-emerald-500 border-emerald-500 text-black' : 'border-slate-700'}`}>
                      {isChecked && <span className="text-[9px] font-extrabold">✓</span>}
                    </div>
                    <span className="text-xs">{m.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Custom split amounts */}
        {splitType === 'amount' && (
          <div className="space-y-2">
            <p className="text-[10px] text-slate-400">Enter custom amount for each member.</p>
            {members.map(m => (
              <div key={m.id} className="flex justify-between items-center bg-slate-900/40 p-2 rounded-xl border border-white/5">
                <span className="text-xs text-slate-300">{m.name}</span>
                <div className="flex items-center space-x-2 w-32">
                  <span className="text-[10px] text-slate-500">{currency}</span>
                  <input
                    type="number"
                    placeholder="0.00"
                    step="any"
                    value={shareAmounts[m.id] || ''}
                    onChange={(e) => setShareAmounts(prev => ({ ...prev, [m.id]: e.target.value }))}
                    className="w-full px-2 py-1 bg-slate-950 border border-white/10 text-right text-xs text-white rounded focus:outline-none focus:border-blue-500 transition"
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Custom split percentages */}
        {splitType === 'percentage' && (
          <div className="space-y-2">
            <p className="text-[10px] text-slate-400">Enter custom percentage. Total must sum to 100%.</p>
            {members.map(m => (
              <div key={m.id} className="flex justify-between items-center bg-slate-900/40 p-2 rounded-xl border border-white/5">
                <span className="text-xs text-slate-300">{m.name}</span>
                <div className="flex items-center space-x-2 w-24">
                  <input
                    type="number"
                    placeholder="0"
                    value={sharePercentages[m.id] || ''}
                    onChange={(e) => setSharePercentages(prev => ({ ...prev, [m.id]: e.target.value }))}
                    className="w-full px-2 py-1 bg-slate-950 border border-white/10 text-right text-xs text-white rounded focus:outline-none focus:border-blue-500 transition"
                  />
                  <span className="text-xs text-slate-500">%</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Individual single split */}
        {splitType === 'individual' && (
          <div className="space-y-2">
            <p className="text-[10px] text-slate-400">Assign the total amount of the bill to a single member.</p>
            <select
              value={individualShareId}
              onChange={(e) => setIndividualShareId(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-900/60 border border-white/5 text-white focus:outline-none focus:border-blue-500 transition text-xs appearance-none"
            >
              {members.map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
        )}

      </div>

      {/* Actions */}
      <div className="border-t border-white/5 pt-4 flex justify-end space-x-3">
        <button
          type="button"
          onClick={onCancel}
          className="px-5 py-2.5 rounded-xl border border-slate-700 hover:border-slate-500 text-slate-300 text-xs font-semibold glass transition"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-500 text-xs font-bold shadow-lg shadow-blue-600/25 transition disabled:opacity-50 flex items-center space-x-2"
        >
          {loading ? 'Saving Bill...' : 'Save Expense'}
        </button>
      </div>
    </form>
  );
}
