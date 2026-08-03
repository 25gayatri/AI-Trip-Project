'use client';

import React from 'react';
import { 
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend,
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  BarChart, Bar
} from 'recharts';
import { CategorySpend, DailySpend } from '../types';

interface BudgetChartsProps {
  budget: number;
  totalSpent: number;
  categorySpending: CategorySpend[];
  dailySpending: DailySpend[];
}

const COLORS = ['#3b82f6', '#10b981', '#6366f1', '#ec4899', '#f59e0b', '#8b5cf6', '#ef4444', '#14b8a6', '#f43f5e', '#64748b'];

export default function BudgetCharts({ budget, totalSpent, categorySpending, dailySpending }: BudgetChartsProps) {
  // Format data for Pie Chart
  const pieData = categorySpending.length > 0 
    ? categorySpending 
    : [{ category: 'No Expenses Yet', amount: 0.01 }];

  // Format data for Bar Chart (Budget vs Actual)
  const barData = [
    { name: 'Limit', Budget: budget },
    { name: 'Spent', Spent: totalSpent }
  ];

  // Format date labels for Line Chart
  const lineData = dailySpending.map(item => ({
    ...item,
    formattedDate: new Date(item.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }));

  return (
    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
      {/* Chart 1: Spent by Category */}
      <div className="glass p-6 rounded-3xl border border-white/5 flex flex-col justify-between h-[360px]">
        <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-4">Spend Category Share</h3>
        <div className="h-[240px] w-full flex items-center justify-center">
          {categorySpending.length === 0 ? (
            <div className="text-slate-500 text-sm italic">No data recorded.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="amount"
                  nameKey="category"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff' }}
                  formatter={(value: any) => [`₹${parseFloat(value).toLocaleString()}`, 'Amount']}
                />
                <Legend layout="horizontal" verticalAlign="bottom" align="center" iconType="circle" wrapperStyle={{ fontSize: '11px', color: '#94a3b8' }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Chart 2: Daily Spending Trend */}
      <div className="glass p-6 rounded-3xl border border-white/5 flex flex-col justify-between h-[360px]">
        <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-4">Daily Cost Trend</h3>
        <div className="h-[240px] w-full flex items-center justify-center">
          {dailySpending.length === 0 ? (
            <div className="text-slate-500 text-sm italic">No expenses recorded yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="formattedDate" stroke="#64748b" style={{ fontSize: '10px' }} />
                <YAxis stroke="#64748b" style={{ fontSize: '10px' }} />
                <Tooltip
                  contentStyle={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff' }}
                  formatter={(value: any) => [`₹${parseFloat(value).toLocaleString()}`, 'Spent']}
                />
                <Line type="monotone" dataKey="amount" stroke="#3b82f6" strokeWidth={3} dot={{ fill: '#3b82f6', r: 4 }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Chart 3: Budget vs Actual Spent */}
      <div className="glass p-6 rounded-3xl border border-white/5 flex flex-col justify-between h-[360px] md:col-span-2 lg:col-span-1">
        <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-4">Budget Limits</h3>
        <div className="h-[240px] w-full flex items-center justify-center">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="name" stroke="#64748b" style={{ fontSize: '11px' }} />
              <YAxis stroke="#64748b" style={{ fontSize: '11px' }} />
              <Tooltip
                contentStyle={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff' }}
                formatter={(value: any) => [`₹${parseFloat(value).toLocaleString()}`, 'Amount']}
              />
              <Bar dataKey="Budget" fill="#10b981" radius={[8, 8, 0, 0]} maxBarSize={50} />
              <Bar dataKey="Spent" fill="#ef4444" radius={[8, 8, 0, 0]} maxBarSize={50} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
