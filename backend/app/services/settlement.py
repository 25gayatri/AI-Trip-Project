from typing import Dict, List, Tuple
from backend.app.models.models import Member, Expense

class SettlementService:
    @staticmethod
    def calculate_settlements(members: List[Member], expenses: List[Expense]) -> Dict:
        """
        Calculate the net balance of each member and determine the minimum set of transactions
        required to settle all debts.
        """
        # 1. Initialize balances map
        member_map = {m.id: m.name for m in members}
        balances = {m.id: 0.0 for m in members}

        # 2. Accumulate net balances: paid - owed
        for exp in expenses:
            # Add what they paid
            for payer in exp.payers:
                if payer.member_id in balances:
                    balances[payer.member_id] += payer.amount
            
            # Subtract what they owe
            for share in exp.shares:
                if share.member_id in balances:
                    balances[share.member_id] -= share.amount

        # Create a name-based balance display dict
        name_balances = {member_map[m_id]: round(bal, 2) for m_id, bal in balances.items()}

        # 3. Separate debtors and creditors
        # Debtors have negative balance (they owe money)
        # Creditors have positive balance (they are owed money)
        debtors: List[Tuple[str, float]] = []
        creditors: List[Tuple[str, float]] = []

        for m_id, bal in balances.items():
            # Use small epsilon to avoid floating point issues (e.g. 0.0001)
            if bal < -0.01:
                debtors.append((m_id, bal))
            elif bal > 0.01:
                creditors.append((m_id, bal))

        # Sort: debtors most negative first, creditors most positive first
        # We sort by absolute value descending
        debtors.sort(key=lambda x: x[1])  # e.g. -1000, -500, -100
        creditors.sort(key=lambda x: x[1], reverse=True) # e.g. 1000, 500, 100

        transactions = []
        d_idx = 0
        c_idx = 0

        # Greedy settlement matching
        while d_idx < len(debtors) and c_idx < len(creditors):
            d_id, d_bal = debtors[d_idx]
            c_id, c_bal = creditors[c_idx]

            # Debtors balances are negative
            debt_remaining = -d_bal
            credit_remaining = c_bal

            # Transfer amount is the minimum of debt remaining and credit remaining
            amount = min(debt_remaining, credit_remaining)
            amount = round(amount, 2)

            if amount > 0.01:
                transactions.append({
                    "from_member_id": d_id,
                    "from_member_name": member_map[d_id],
                    "to_member_id": c_id,
                    "to_member_name": member_map[c_id],
                    "amount": amount
                })

            # Update balances in-place
            debtors[d_idx] = (d_id, d_bal + amount)
            creditors[c_idx] = (c_id, c_bal - amount)

            # Move indices if balance is settled
            if abs(debtors[d_idx][1]) < 0.01:
                d_idx += 1
            if abs(creditors[c_idx][1]) < 0.01:
                c_idx += 1

        return {
            "balances": name_balances,
            "transactions": transactions
        }
