-- A transaction linked to a debt only as proof: it does not change the balance
ALTER TYPE "DebtRole" ADD VALUE IF NOT EXISTS 'EVIDENCE';
