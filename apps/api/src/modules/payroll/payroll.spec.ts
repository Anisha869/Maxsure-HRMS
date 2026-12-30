import { calculateAnnualTax, computeMonthlyPayslip, StatutoryRuleSet } from './payroll.module';

const defaultRules: StatutoryRuleSet = {
  epfEnabled: true,
  epfEmployeeRate: 12,
  epfEmployerRate: 12,
  epfWageCeiling: 15000,
  epfApplyCeiling: true,
  esiEnabled: true,
  esiEmployeeRate: 0.75,
  esiEmployerRate: 3.25,
  esiGrossCeiling: 21000,
  ptEnabled: true,
  ptMonthlyAmount: 200,
  ptMinGrossThreshold: 15000,
  tdsEnabled: true,
  tdsStandardDeduction: 75000,
  tdsSlabsJson: [
    { upTo: 400000, rate: 0 },
    { upTo: 800000, rate: 5 },
    { upTo: 1200000, rate: 10 },
    { upTo: 1600000, rate: 15 },
    { upTo: 2000000, rate: 20 },
    { upTo: 2400000, rate: 25 },
    { upTo: null, rate: 30 },
  ],
  overtimeMultiplier: 1.5,
};

describe('Payroll Statutory Engine (India)', () => {
  it('caps EPF at 12% of ₹15,000 ceiling and skips ESI above ₹21,000', () => {
    const res = computeMonthlyPayslip({
      basic: 45000,
      hra: 22000,
      allowances: 33000,
      workingDays: 22,
      lopDays: 0,
      overtimeHours: 0,
      incentives: 0,
      pfOptedIn: true,
      rules: defaultRules,
    });
    expect(res.grossEarnings).toBe(100000);
    expect(res.pfEmployee).toBe(1800);
    expect(res.pfEmployer).toBe(1800);
    expect(res.esiEmployee).toBe(0);
    expect(res.professionalTax).toBe(200);
    expect(res.tds).toBeGreaterThan(0);
    expect(res.netPay).toBe(res.grossEarnings - res.totalDeductions);
  });

  it('applies ESI and pro-rates earnings for unpaid leave (LOP)', () => {
    const res = computeMonthlyPayslip({
      basic: 10000,
      hra: 4000,
      allowances: 6000,
      workingDays: 20,
      lopDays: 2,
      overtimeHours: 0,
      incentives: 0,
      pfOptedIn: true,
      rules: defaultRules,
    });
    expect(res.paidDays).toBe(18);
    expect(res.grossEarnings).toBe(18000);
    expect(res.esiEmployee).toBe(Math.round(18000 * 0.0075));
    expect(res.pfEmployee).toBe(Math.round(9000 * 0.12));
  });

  it('computes annual tax with 4% cess and standard deduction', () => {
    expect(calculateAnnualTax(450000, 75000, defaultRules.tdsSlabsJson)).toBe(0);
    expect(calculateAnnualTax(1500000, 75000, defaultRules.tdsSlabsJson)).toBeGreaterThan(0);
  });
});
