import { describe, expect, it } from 'vitest';
import { loanSummary } from '@/lib/finance';
import { canOpen } from '@/lib/roles';
const loan = { id: 'l1', amount: 1000, due_on: '2026-12-05' };
describe('personal loans', () => {
  it('money remaining is principal minus repayments for that loan only', () => {
    expect(loanSummary(loan, [{ loan_id: 'l1', amount: 250 }, { loan_id: 'other', amount: 999 }], '2026-12-02')).toEqual({ lent: 1000, paid: 250, balance: 750, status: 'partial' });
  });
  it('unpaid loans have their full balance', () => { expect(loanSummary(loan, [], '2026-12-02').status).toBe('unpaid'); });
  it('a fully repaid loan stays repaid after the due date', () => { expect(loanSummary(loan, [{ loan_id: 'l1', amount: '1000' }], '2026-12-06').status).toBe('repaid'); });
  it('outstanding loans become overdue only after the due date', () => {
    expect(loanSummary(loan, [], '2026-12-05').status).toBe('unpaid');
    expect(loanSummary(loan, [], '2026-12-06').status).toBe('overdue');
  });
  it('loans with no due date never become overdue', () => { expect(loanSummary({ ...loan, due_on: null }, [], '2027-12-06').status).toBe('unpaid'); });
  it('only owners and managers can open personal loans', () => {
    expect(canOpen('owner', '/loans')).toBe(true); expect(canOpen('manager', '/loans')).toBe(true);
    expect(canOpen('cashier', '/loans')).toBe(false); expect(canOpen('stock', '/loans')).toBe(false);
  });
});
