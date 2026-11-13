/**
 * Indian Rupee (INR) Minor Units (Paise) Helpers
 * 1 Rupee = 100 Paise.
 * Uses integer math to prevent floating point imprecision.
 */

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

export function formatINR(
  paise: number,
  options: { showPrefix?: boolean; absolute?: boolean } = {}
): string {
  const { showPrefix = true, absolute = false } = options;
  const value = absolute ? Math.abs(paise) : paise;
  const inRupees = value / 100;

  // Format with Indian numbering system (e.g. 1,00,000.00)
  const formatted = inRupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return showPrefix ? `₹${formatted}` : formatted;
}
