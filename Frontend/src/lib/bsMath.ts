import { OptionType, PositionSide } from '../types';

const INV_SQRT_2PI = 0.3989422804014327;

export function normPdf(x: number): number {
  return INV_SQRT_2PI * Math.exp(-0.5 * x * x);
}

/**
 * High-precision standard normal CDF N(x), max error < 7.5e-8 across (-inf, +inf).
 */
export function normCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1.0 / (1.0 + 0.3275911 * z);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1.0 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-z * z);
  return 0.5 * (1.0 + sign * erf);
}

export interface BSMResult {
  d1: number;
  d2: number;
  callPrice: number;
  putPrice: number;
  selectedPrice: number;
  intrinsicValue: number;
  timeValue: number;
  moneynessCode: 'ITM' | 'ATM' | 'OTM';
  moneynessLabel: string;
  moneynessPct: number;
  breakeven: number;
  breakevenMovePct: number;
  parityDiff: number;
  // Selected Greeks (Desk conventions)
  delta: number;
  gamma: number;
  theta: number; // Daily ($ / calendar day)
  thetaAnnual: number;
  vega: number; // Per +1.0% vol move
  vegaRaw: number;
  rho: number; // Per +1.0% rate move
  rhoRaw: number;
  vanna: number;
  volga: number;
  charm: number;
  probItm: number;
  omega: number;
  // Explicit Call & Put side-by-side Greeks
  deltaCall: number;
  deltaPut: number;
  thetaCall: number;
  thetaPut: number;
  rhoCall: number;
  rhoPut: number;
}

export function computeBSM(
  spot: number,
  strike: number,
  daysToMaturity: number,
  riskFreeRate: number,
  dividendYield: number,
  volatility: number,
  optionType: OptionType = 'call'
): BSMResult {
  const S = Math.max(0.01, spot);
  const K = Math.max(0.01, strike);
  const T = Math.max(1e-5, daysToMaturity / 365.0);
  const sigma = Math.max(0.005, volatility);
  const r = riskFreeRate;
  const q = dividendYield;

  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;

  const disc = Math.exp(-r * T);
  const divDisc = Math.exp(-q * T);

  const cdfD1 = normCdf(d1);
  const cdfD2 = normCdf(d2);
  const cdfNegD1 = normCdf(-d1);
  const cdfNegD2 = normCdf(-d2);
  const pdfD1 = normPdf(d1);

  const callPrice = Math.max(0.0, S * divDisc * cdfD1 - K * disc * cdfD2);
  const putPrice = Math.max(0.0, K * disc * cdfNegD2 - S * divDisc * cdfNegD1);

  const isCall = optionType === 'call';
  const selectedPrice = isCall ? callPrice : putPrice;

  const intrinsicValue = isCall ? Math.max(0.0, S - K) : Math.max(0.0, K - S);
  const timeValue = Math.max(0.0, selectedPrice - intrinsicValue);

  const relDiff = Math.abs(S - K) / K;
  let moneynessCode: 'ITM' | 'ATM' | 'OTM' = 'OTM';
  let moneynessLabel = 'Out of the Money';
  if (relDiff <= 0.005) {
    moneynessCode = 'ATM';
    moneynessLabel = 'At the Money';
  } else if ((isCall && S > K) || (!isCall && S < K)) {
    moneynessCode = 'ITM';
    moneynessLabel = 'In the Money';
  }
  const moneynessPct = isCall ? ((S - K) / K) * 100.0 : ((K - S) / K) * 100.0;

  const breakeven = isCall ? K + selectedPrice : Math.max(0.0, K - selectedPrice);
  const breakevenMovePct = ((breakeven - S) / S) * 100.0;

  // Put-Call Parity residual check: (C - P) - (S*e^(-qT) - K*e^(-rT))
  const parityDiff = (callPrice - putPrice) - (S * divDisc - K * disc);

  const deltaCall = divDisc * cdfD1;
  const deltaPut = deltaCall - divDisc;
  const gamma = (divDisc * pdfD1) / (S * sigma * sqrtT);

  const thetaCallAnnual =
    (-S * divDisc * pdfD1 * sigma) / (2.0 * sqrtT) -
    r * K * disc * cdfD2 +
    q * S * divDisc * cdfD1;
  const thetaPutAnnual =
    (-S * divDisc * pdfD1 * sigma) / (2.0 * sqrtT) +
    r * K * disc * cdfNegD2 -
    q * S * divDisc * cdfNegD1;

  const vegaRaw = S * divDisc * pdfD1 * sqrtT;
  const rhoCallRaw = K * T * disc * cdfD2;
  const rhoPutRaw = -K * T * disc * cdfNegD2;

  const vanna = (-divDisc * pdfD1 * (d2 / sigma)) / 100.0;
  const volga = (vegaRaw * ((d1 * d2) / sigma)) / 10000.0;
  const commonCharm =
    (divDisc * pdfD1 * (2.0 * (r - q) * T - d2 * sigma * sqrtT)) / (2.0 * T * sigma * sqrtT);
  const charmCall = (q * divDisc * cdfD1 - commonCharm) / 365.0;
  const charmPut = (-q * divDisc * cdfNegD1 - commonCharm) / 365.0;

  const delta = isCall ? deltaCall : deltaPut;
  const thetaAnnual = isCall ? thetaCallAnnual : thetaPutAnnual;
  const rhoRaw = isCall ? rhoCallRaw : rhoPutRaw;
  const probItm = isCall ? cdfD2 : cdfNegD2;
  const omega = selectedPrice > 1e-6 ? (delta * S) / selectedPrice : 0.0;

  return {
    d1,
    d2,
    callPrice,
    putPrice,
    selectedPrice,
    intrinsicValue,
    timeValue,
    moneynessCode,
    moneynessLabel,
    moneynessPct,
    breakeven,
    breakevenMovePct,
    parityDiff,
    delta,
    gamma,
    theta: thetaAnnual / 365.0,
    thetaAnnual,
    vega: vegaRaw / 100.0,
    vegaRaw,
    rho: rhoRaw / 100.0,
    rhoRaw,
    vanna,
    volga,
    charm: isCall ? charmCall : charmPut,
    probItm,
    omega,
    deltaCall,
    deltaPut,
    thetaCall: thetaCallAnnual / 365.0,
    thetaPut: thetaPutAnnual / 365.0,
    rhoCall: rhoCallRaw / 100.0,
    rhoPut: rhoPutRaw / 100.0,
  };
}

/**
 * Exact replica of the user's original script logic for live side-by-side bug demonstration!
 */
export function computeLegacyScriptBuggy(
  spot: number,
  strike: number,
  daysToMaturity: number,
  riskFreeRate: number,
  vix: number,
  optionType: OptionType
) {
  const bsmWithVix = computeBSM(spot, strike, daysToMaturity, riskFreeRate, 0.0, vix, optionType);
  const intrinsic = optionType === 'call' ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
  const payoff = intrinsic - bsmWithVix.selectedPrice;
  const wrongMoneyness =
    payoff > 0 ? 'in the money' : payoff < 0 ? 'out of the money' : 'breakeven';

  // Original bug: delta_call >= 0 is ALWAYS true, so Call Greeks were always returned even for Puts!
  return {
    vixUsed: vix,
    price: bsmWithVix.selectedPrice,
    callPrice: bsmWithVix.callPrice,
    putPrice: bsmWithVix.putPrice,
    reportedMoneyness: wrongMoneyness,
    reportedDelta: bsmWithVix.deltaCall, // BUG: always positive call delta!
    reportedTheta: bsmWithVix.thetaCall * 365.0, // BUG: always call & unscaled annual!
    reportedVega: bsmWithVix.vegaRaw, // Unscaled per 100% vol move
    reportedRho: bsmWithVix.rhoCall * 100.0, // BUG: always call & unscaled!
    plotCoversSpot: spot >= 40 && spot <= 200,
  };
}

export function computePositionPnL(
  optionVal: number,
  entryPremium: number,
  side: PositionSide,
  contracts: number
): number {
  const diff = side === 'long' ? optionVal - entryPremium : entryPremium - optionVal;
  return diff * 100 * contracts;
}
