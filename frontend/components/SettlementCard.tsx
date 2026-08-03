'use client';

import React, { useState } from 'react';
import { IndianRupee, CheckCircle2, UserCheck, Copy, Info, Loader2, Sparkles } from 'lucide-react';
import { useParams } from 'next/navigation';
import { api } from '../services/api';
import { SettlementData } from '../types';

interface SettlementCardProps {
  settlements: SettlementData;
  currency: string;
  onSettleDebt: (fromMemberId: string, toMemberId: string, amount: number) => Promise<void>;
}

export default function SettlementCard({ settlements, currency, onSettleDebt }: SettlementCardProps) {
  const params = useParams();
  const tripId = params.id as string;

  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loadingExplanation, setLoadingExplanation] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSettle = async (fromId: string, toId: string, amount: number, idx: number) => {
    const key = `${fromId}-${toId}-${idx}`;
    setSettlingId(key);
    try {
      await onSettleDebt(fromId, toId, amount);
      // Clear explanation when transactions update so user can re-generate
      setExplanation(null);
    } catch (err) {
      alert("Failed to settle debt.");
    } finally {
      setSettlingId(null);
    }
  };

  const copyPaymentPrompt = (fromName: string, toName: string, amount: number, idx: number) => {
    const text = `Hey ${toName}, just transferred ₹${amount.toLocaleString()} ${currency} for our trip settlement. Please check!`;
    navigator.clipboard.writeText(text);
    const key = `copy-${idx}`;
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const fetchAIExplanation = async () => {
    if (!tripId) return;
    setLoadingExplanation(true);
    setError(null);
    try {
      const response = await api.getSettlementsExplanation(tripId);
      setExplanation(response.explanation);
    } catch (err: any) {
      console.error("AI explanation error:", err);
      setError("Could not generate explanation. Make sure Ollama or Gemini is configured.");
    } finally {
      setLoadingExplanation(false);
    }
  };

  const { transactions } = settlements;

  return (
    <div className="glass p-6 rounded-3xl border border-white/5 space-y-6">
      <div className="flex justify-between items-center border-b border-white/5 pb-4">
        <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-2">
          <UserCheck className="h-5 w-5 text-emerald-400" />
          <span>Optimized Settlement Payments</span>
        </h3>
        
        {transactions.length > 0 && (
          <button
            onClick={fetchAIExplanation}
            disabled={loadingExplanation}
            className="px-3.5 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 font-semibold text-xs rounded-xl border border-blue-500/25 transition duration-300 flex items-center space-x-1.5 disabled:opacity-50"
          >
            {loadingExplanation ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-blue-400" />
                <span>Explaining...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 text-blue-400" />
                <span>Explain Debts</span>
              </>
            )}
          </button>
        )}
      </div>

      {transactions.length === 0 ? (
        <div className="text-center py-8">
          <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto mb-3" />
          <p className="text-sm text-slate-300 font-semibold">All Debts are Settled!</p>
          <p className="text-xs text-slate-500 mt-1">Excellent! No transactions needed.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {transactions.map((tx, idx) => {
            const key = `${tx.from_member_id}-${tx.to_member_id}-${idx}`;
            const isSettling = settlingId === key;
            const isCopied = copiedId === `copy-${idx}`;

            return (
              <div 
                key={idx}
                className="p-4 rounded-2xl bg-slate-900/40 border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-emerald-500/25 transition duration-300"
              >
                {/* Transaction details */}
                <div className="flex items-center space-x-3.5">
                  <div className="h-10 w-10 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center font-bold text-sm">
                    {tx.from_member_name.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm text-slate-200">
                      <strong className="text-white font-bold">{tx.from_member_name}</strong> owes <strong className="text-white font-bold">{tx.to_member_name}</strong>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">Pay via UPI / Cash / Card</p>
                  </div>
                </div>

                {/* Amount and actions */}
                <div className="flex items-center justify-between md:justify-end gap-4 border-t md:border-t-0 border-white/5 pt-3.5 md:pt-0">
                  <div className="text-right">
                    <span className="text-[10px] text-slate-500 uppercase block font-semibold">Transfer</span>
                    <span className="text-base font-extrabold text-emerald-400 flex items-center justify-end">
                      <IndianRupee className="h-4 w-4" />
                      {tx.amount.toLocaleString()} {currency}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => copyPaymentPrompt(tx.from_member_name, tx.to_member_name, tx.amount, idx)}
                      className="p-2 bg-slate-950 border border-white/10 hover:bg-slate-900 text-slate-400 hover:text-white rounded-xl transition flex items-center space-x-1"
                      title="Copy transfer notification message"
                    >
                      {isCopied ? (
                        <span className="text-[10px] font-bold text-emerald-400 px-1">Copied!</span>
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                    
                    <button
                      onClick={() => handleSettle(tx.from_member_id, tx.to_member_id, tx.amount, idx)}
                      disabled={!!settlingId}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md transition disabled:opacity-50 flex items-center space-x-1"
                    >
                      {isSettling ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" />
                          <span>Settling...</span>
                        </>
                      ) : (
                        <span>Mark Settled</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* AI Explanation Box */}
      {(explanation || error) && (
        <div className="p-5 rounded-2xl bg-blue-950/20 border border-blue-500/10 space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <h4 className="text-xs font-bold text-blue-400 flex items-center space-x-1.5 uppercase tracking-wider">
            <Sparkles className="h-4 w-4 text-blue-400" />
            <span>AI Settlement Insight</span>
          </h4>
          {error ? (
            <p className="text-xs text-red-400/90">{error}</p>
          ) : (
            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap font-medium">
              {explanation}
            </p>
          )}
        </div>
      )}
      
      <div className="p-3 bg-blue-500/5 rounded-xl border border-blue-500/10 text-[11px] text-slate-400 flex items-start space-x-2">
        <Info className="h-4 w-4 text-blue-400 flex-shrink-0 mt-0.5" />
        <span>
          <strong>How it works:</strong> Click &quot;Mark Settled&quot; to automatically post a payment transaction of the specified amount, resolving the balance in the ledger.
        </span>
      </div>
    </div>
  );
}
