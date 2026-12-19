export type OptionType = 'call' | 'put';
export type PositionSide = 'long' | 'short';
export type VolSource = 'iv' | 'hv30' | 'hv252' | 'vix' | 'custom';

export interface MacroBenchmarks {
  vix: number;
  risk_free_rate: number;
  ten_year_yield: number;
  as_of: string;
}

export interface CompanySummary {
  ticker: string;
  name: string;
  sector: string;
  spot: number;
  prev_close: number;
  change: number;
  change_pct: number;
  high_52w: number;
  low_52w: number;
  hv_30d: number;
  hv_90d: number;
  hv_252d: number;
  vol_regime_ratio: number;
  dividend_yield: number;
  atm_30d_call: number;
  atm_30d_put: number;
  atm_call_pct_spot: number;
  atm_straddle: number;
  implied_30d_move_pct: number;
  atm_delta: number;
  atm_gamma: number;
  atm_theta_daily: number;
  atm_vega: number;
  sparkline: number[];
}

export interface HistoryPoint {
  date: string;
  close: number;
  high: number;
  low: number;
  sma20: number;
  sma50: number;
  hv30: number;
  volume: number;
}

export interface CompanyDetail {
  ticker: string;
  name: string;
  sector: string;
  spot: number;
  prev_close: number;
  change: number;
  change_pct: number;
  high_52w: number;
  low_52w: number;
  hv_30d: number;
  hv_90d: number;
  hv_252d: number;
  chain_atm_iv: number;
  vix: number;
  risk_free_rate: number;
  ten_year_yield: number;
  dividend_yield: number;
  expiries: string[];
  current_date: string;
  history: HistoryPoint[];
}

export interface OptionChainRow {
  contractSymbol: string;
  strike: number;
  bid: number;
  ask: number;
  mid: number;
  lastPrice: number;
  stale_last: boolean;
  volume: number;
  openInterest: number;
  yf_iv: number | null;
  solved_iv: number | null;
  bs_price: number;
  edge: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  moneyness: 'ITM' | 'ATM' | 'OTM';
}

export interface OptionChainPayload {
  ticker: string;
  spot: number;
  expiry: string;
  actual_days: number;
  expiries: string[];
  risk_free_rate: number;
  dividend_yield: number;
  model_volatility: number;
  hv_30d: number;
  vix: number;
  calls: OptionChainRow[];
  puts: OptionChainRow[];
}

export interface MarketMatch {
  expiry: string;
  actual_days: number;
  matched_strike: number;
  contractSymbol: string;
  bid: number;
  ask: number;
  mid_price: number;
  last_price: number;
  stale_last: boolean;
  market_iv: number | null;
  bs_matched_contract_price: number;
  volume: number;
  openInterest: number;
}
