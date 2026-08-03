'use client';

import { AlertCircle, TrendingUp, Info } from 'lucide-react';
import { BudgetDashboardData } from '../types';

interface BudgetTrackerProps {
  budgetDashboard: BudgetDashboardData;
  currency: string;
}

export default function BudgetTracker({ budgetDashboard, currency }: BudgetTrackerProps) {
  const { budget, total_spent, remaining_budget, category_spending } = budgetDashboard;
  const spentPercent = budget > 0 ? (total_spent / budget) * 100 : 0;
  const isOverBudget = total_spent > budget;

  // Find highest category spend
  const sortedCategories = [...category_spending].sort((a, b) => b.amount - a.amount);
  const highestCategory = sortedCategories[0];

  return (
    <div className="glass p-6 rounded-3xl border border-white/5 space-y-6">
      <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-4 flex items-center space-x-2">
        <TrendingUp className="h-5 w-5 text-accent-teal" />
        <span>Budget Pool & Limit Tracking</span>
      </h3>

      {/* Progress bar */}
      <div className="space-y-2">
        <div className="flex justify-between items-end">
          <span className="text-xs text-slate-400 font-light">Budget Usage ({Math.round(spentPercent)}%)</span>
          <span className="text-sm font-bold text-slate-200">
            ₹{total_spent.toLocaleString()} / ₹{budget.toLocaleString()} {currency}
          </span>
        </div>
        <div className="h-3 w-full bg-slate-950 rounded-full overflow-hidden border border-white/5">
          <div
            style={{ width: `${Math.min(100, spentPercent)}%` }}
            className={`h-full rounded-full transition-all duration-500 ${
              isOverBudget ? 'bg-red-500 shadow-md shadow-red-500/10' : 'bg-accent-teal'
            }`}
          />
        </div>
      </div>

      {/* Alert banners */}
      {isOverBudget && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-start space-x-2.5">
          <AlertCircle className="h-4.5 w-4.5 text-red-500 flex-shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold">Budget Exceeded!</strong>
            <p className="mt-0.5 text-slate-400">Total spending exceeds the overall trip limit by ₹{(total_spent - budget).toLocaleString()} {currency}. Consider reducing entertainment or food expenses.</p>
          </div>
        </div>
      )}

      {!isOverBudget && spentPercent >= 80 && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs flex items-start space-x-2.5">
          <AlertCircle className="h-4.5 w-4.5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold">Approaching Budget Limit!</strong>
            <p className="mt-0.5 text-slate-400">You have used {Math.round(spentPercent)}% of the budget. Only ₹{remaining_budget.toLocaleString()} {currency} is left.</p>
          </div>
        </div>
      )}

      {/* Category breakdown list */}
      <div className="space-y-4 pt-2">
        <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Category Wise Usage</h4>
        {category_spending.length === 0 ? (
          <p className="text-xs text-slate-500 italic">No expenses recorded yet.</p>
        ) : (
          <div className="space-y-3.5">
            {category_spending.map((cat, idx) => {
              const catPercent = total_spent > 0 ? (cat.amount / total_spent) * 100 : 0;
              return (
                <div key={idx} className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-medium text-slate-200">{cat.category}</span>
                    <span className="text-slate-400 font-semibold">
                      ₹{cat.amount.toLocaleString()} ({Math.round(catPercent)}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-950/80 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${catPercent}%` }}
                      className="h-full bg-blue-500/70 rounded-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {highestCategory && highestCategory.amount > 0 && (
        <div className="p-3 bg-slate-900/40 border border-white/5 rounded-xl text-xs text-slate-400 flex items-start space-x-2">
          <Info className="h-4 w-4 text-accent-teal mt-0.5 flex-shrink-0" />
          <span>
            Highest spending category is <strong className="text-white">{highestCategory.category}</strong> at <strong className="text-white">₹{highestCategory.amount.toLocaleString()} {currency}</strong>.
          </span>
        </div>
      )}
    </div>
  );
}
