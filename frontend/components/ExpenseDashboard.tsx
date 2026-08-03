'use client';

import React, { useState } from 'react';
import { 
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend,
  LineChart, Line, XAxis, YAxis, CartesianGrid
} from 'recharts';
import { 
  IndianRupee, CreditCard, Users, ShieldAlert, 
  TrendingUp, Image as ImageIcon, Eye, X, CheckSquare 
} from 'lucide-react';
import { BudgetDashboardData, SettlementData, Expense, Member } from '../types';

interface ExpenseDashboardProps {
  budgetDashboard: BudgetDashboardData;
  settlements: SettlementData | null;
  expenses: Expense[];
  members: Member[];
  currency: string;
}

const COLORS = ['#3b82f6', '#10b981', '#6366f1', '#ec4899', '#f59e0b', '#8b5cf6', '#ef4444', '#14b8a6', '#f43f5e', '#64748b'];

export default function ExpenseDashboard({ 
  budgetDashboard, settlements, expenses, members, currency 
}: ExpenseDashboardProps) {
  const [selectedReceipt, setSelectedReceipt] = useState<string | null>(null);

  const { budget, total_spent, remaining_budget, category_spending, daily_spending } = budgetDashboard;
  const spentPercent = budget > 0 ? (total_spent / budget) * 100 : 0;
  
  // Calculate Top Spenders (aggregate payer totals)
  const spenderMap: { [id: string]: { name: string; amount: number } } = {};
  
  // Initialize all members
  members.forEach(m => {
    spenderMap[m.id] = { name: m.name, amount: 0 };
  });

  // Accumulate payments
  expenses.forEach(exp => {
    exp.payers.forEach(p => {
      if (spenderMap[p.member_id]) {
        spenderMap[p.member_id].amount += p.amount;
      } else {
        spenderMap[p.member_id] = { name: p.member_name, amount: p.amount };
      }
    });
  });

  const topSpenders = Object.values(spenderMap).sort((a, b) => b.amount - a.amount);
  const highestSpender = topSpenders[0];

  // Get expenses that contain receipt images
  const receiptExpenses = expenses.filter(exp => exp.receipt_image);

  // Line Chart Data
  const lineData = daily_spending.map(item => ({
    ...item,
    formattedDate: new Date(item.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }));

  // Pie Chart Data
  const pieData = category_spending.length > 0 
    ? category_spending 
    : [{ category: 'No Expenses', amount: 0.01 }];

  return (
    <div className="space-y-8">
      {/* 1. Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
        
        {/* Card 1: Total Spent */}
        <div className="glass p-5 rounded-3xl border border-white/5 relative overflow-hidden flex flex-col justify-between h-32">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider">Total Spent</span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/10">
              <IndianRupee className="h-4.5 w-4.5" />
            </div>
          </div>
          <div>
            <h4 className="text-xl md:text-2xl font-extrabold text-white">
              ₹{total_spent.toLocaleString()}
            </h4>
            <p className="text-[10px] text-slate-500 mt-1 font-light">Across all travel categories</p>
          </div>
        </div>

        {/* Card 2: Budget Pool Usage */}
        <div className="glass p-5 rounded-3xl border border-white/5 relative overflow-hidden flex flex-col justify-between h-32">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider">Budget Pool</span>
            <div className="p-2 rounded-xl bg-teal-500/10 text-accent-teal border border-teal-500/10">
              <TrendingUp className="h-4.5 w-4.5" />
            </div>
          </div>
          <div>
            <h4 className="text-xl md:text-2xl font-extrabold text-white">
              {Math.round(spentPercent)}% Used
            </h4>
            <div className="h-1.5 w-full bg-slate-950 rounded-full mt-2 overflow-hidden border border-white/5">
              <div 
                style={{ width: `${Math.min(100, spentPercent)}%` }} 
                className={`h-full rounded-full ${total_spent > budget ? 'bg-red-500' : 'bg-accent-teal'}`}
              />
            </div>
          </div>
        </div>

        {/* Card 3: Pending Settlements */}
        <div className="glass p-5 rounded-3xl border border-white/5 relative overflow-hidden flex flex-col justify-between h-32">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider">Settlements</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/10">
              <Users className="h-4.5 w-4.5" />
            </div>
          </div>
          <div>
            <h4 className="text-xl md:text-2xl font-extrabold text-white">
              {settlements?.transactions.length || 0} Transfers
            </h4>
            <p className="text-[10px] text-slate-500 mt-1 font-light">Required to clear all balances</p>
          </div>
        </div>

        {/* Card 4: Top Spender */}
        <div className="glass p-5 rounded-3xl border border-white/5 relative overflow-hidden flex flex-col justify-between h-32">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider">Top Spender</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/10">
              <CreditCard className="h-4.5 w-4.5" />
            </div>
          </div>
          <div>
            <h4 className="text-xl md:text-2xl font-extrabold text-white truncate max-w-[150px]">
              {highestSpender && highestSpender.amount > 0 ? highestSpender.name.split(' ')[0] : 'None'}
            </h4>
            <p className="text-[10px] text-slate-500 mt-1 font-light">
              Paid ₹{highestSpender && highestSpender.amount > 0 ? highestSpender.amount.toLocaleString() : '0'}
            </p>
          </div>
        </div>

      </div>

      {/* 2. Charts Row */}
      <div className="grid md:grid-cols-2 gap-6 md:gap-8">
        
        {/* Category Share */}
        <div className="glass p-6 rounded-3xl border border-white/5 flex flex-col justify-between h-[360px]">
          <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-4">Spend Category Share</h3>
          <div className="h-[250px] w-full flex items-center justify-center">
            {category_spending.length === 0 ? (
              <div className="text-slate-500 text-xs italic">No expenses recorded yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="amount"
                    nameKey="category"
                  >
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ background: '#0b0f19', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                    formatter={(value: any) => [`₹${parseFloat(value).toLocaleString()}`, 'Amount']}
                  />
                  <Legend layout="horizontal" verticalAlign="bottom" align="center" iconType="circle" wrapperStyle={{ fontSize: '10px', color: '#94a3b8', paddingTop: '10px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Daily cost trend */}
        <div className="glass p-6 rounded-3xl border border-white/5 flex flex-col justify-between h-[360px]">
          <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-4">Daily Cost Trend</h3>
          <div className="h-[250px] w-full flex items-center justify-center">
            {daily_spending.length === 0 ? (
              <div className="text-slate-500 text-xs italic">No expenses recorded yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lineData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey="formattedDate" stroke="#64748b" style={{ fontSize: '9px' }} />
                  <YAxis stroke="#64748b" style={{ fontSize: '9px' }} />
                  <Tooltip
                    contentStyle={{ background: '#0b0f19', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                    formatter={(value: any) => [`₹${parseFloat(value).toLocaleString()}`, 'Spent']}
                  />
                  <Line type="monotone" dataKey="amount" stroke="#14b8a6" strokeWidth={3} dot={{ fill: '#14b8a6', r: 4 }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

      </div>

      {/* 3. Bottom Row: Top Spenders & Recent Receipts */}
      <div className="grid md:grid-cols-2 gap-6 md:gap-8">
        
        {/* Top Spenders list */}
        <div className="glass p-6 rounded-3xl border border-white/5 space-y-4">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Top Spenders Ranking</h3>
          <div className="space-y-3.5">
            {topSpenders.map((s, idx) => {
              const maxAmt = topSpenders[0]?.amount || 1;
              const ratio = (s.amount / maxAmt) * 100;
              return (
                <div key={s.name} className="flex items-center justify-between gap-4">
                  <div className="flex items-center space-x-3 w-1/3">
                    <span className="text-xs text-slate-500 font-bold">#{idx + 1}</span>
                    <span className="text-xs text-slate-200 font-semibold truncate" title={s.name}>{s.name}</span>
                  </div>
                  <div className="flex-grow h-2 bg-slate-950/60 rounded-full overflow-hidden">
                    <div 
                      style={{ width: `${ratio}%` }} 
                      className="h-full bg-gradient-to-r from-teal-500 to-emerald-400 rounded-full"
                    />
                  </div>
                  <span className="text-xs font-bold text-white text-right w-20">
                    ₹{s.amount.toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent Receipts image slider */}
        <div className="glass p-6 rounded-3xl border border-white/5 space-y-4">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Recent Scanned Receipts</h3>
          {receiptExpenses.length === 0 ? (
            <div className="h-40 border border-dashed border-white/5 rounded-2xl flex flex-col items-center justify-center text-center p-4">
              <ImageIcon className="h-8 w-8 text-slate-600 mb-2" />
              <p className="text-[11px] text-slate-500">No scanned receipt records present.</p>
              <p className="text-[10px] text-slate-600 mt-1">Upload receipt images when adding expenses.</p>
            </div>
          ) : (
            <div className="flex space-x-3 overflow-x-auto pb-2 scrollbar-none">
              {receiptExpenses.map(exp => (
                <div 
                  key={exp.id} 
                  className="flex-shrink-0 w-24 h-32 rounded-xl overflow-hidden relative group border border-white/10 bg-slate-950/40 cursor-pointer shadow-md"
                  onClick={() => setSelectedReceipt(exp.receipt_image || null)}
                >
                  <img src={exp.receipt_image} alt={exp.title} className="w-full h-full object-cover transition duration-300 group-hover:scale-105" />
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition duration-200">
                    <Eye className="h-5 w-5 text-white" />
                  </div>
                  <div className="absolute bottom-0 inset-x-0 p-1.5 bg-black/85 text-center">
                    <p className="text-[9px] text-white font-semibold truncate" title={exp.title}>{exp.title}</p>
                    <p className="text-[8px] text-accent-teal mt-0.5 font-bold">₹{exp.amount.toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* Lightbox Modal for Scanned Receipt */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-55 flex items-center justify-center p-6 bg-slate-950/90 backdrop-blur-md">
          <div className="relative max-w-2xl max-h-[85vh] flex flex-col items-center justify-center animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setSelectedReceipt(null)}
              className="absolute -top-12 right-0 p-2.5 bg-white/10 hover:bg-white/20 text-white rounded-full border border-white/10 transition"
              title="Close Preview"
            >
              <X className="h-5 w-5" />
            </button>
            <img src={selectedReceipt} alt="Scanned Receipt Lightbox" className="rounded-2xl max-h-[75vh] max-w-full object-contain border border-white/10 shadow-2xl bg-slate-900" />
          </div>
        </div>
      )}

    </div>
  );
}
