/** Profit is worked out from sales less tax, refunds and costs. Sales alone are never called profit. */
export type ProfitInput = {
  salesTotal: number; tax: number; refunds: number; refundedTax: number; cogs: number; wastage: number; expenses: number;
};
export function profitOf(i: ProfitInput) {
  const revenue = i.salesTotal - i.tax - (i.refunds - i.refundedTax);
  const grossProfit = revenue - i.cogs;
  return { revenue, grossProfit, netProfit: grossProfit - i.wastage - i.expenses };
}

export type DayRow = { date: string; orders: number; total: number; tax: number; refunds: number; cost: number };