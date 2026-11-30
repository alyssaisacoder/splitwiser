// Countries offered when creating a trip, with the currency used there.
export const COUNTRIES = [
  { c: 'JP', n: 'Japan', cur: 'JPY' }, { c: 'KR', n: 'South Korea', cur: 'KRW' }, { c: 'CN', n: 'China', cur: 'CNY' },
  { c: 'TW', n: 'Taiwan', cur: 'TWD' }, { c: 'HK', n: 'Hong Kong', cur: 'HKD' }, { c: 'MO', n: 'Macau', cur: 'MOP' },
  { c: 'TH', n: 'Thailand', cur: 'THB' }, { c: 'MY', n: 'Malaysia', cur: 'MYR' }, { c: 'ID', n: 'Indonesia', cur: 'IDR' },
  { c: 'VN', n: 'Vietnam', cur: 'VND' }, { c: 'PH', n: 'Philippines', cur: 'PHP' }, { c: 'KH', n: 'Cambodia', cur: 'USD' },
  { c: 'MM', n: 'Myanmar', cur: 'MMK' }, { c: 'LA', n: 'Laos', cur: 'LAK' }, { c: 'BN', n: 'Brunei', cur: 'BND' },
  { c: 'SG', n: 'Singapore', cur: 'SGD' }, { c: 'IN', n: 'India', cur: 'INR' }, { c: 'LK', n: 'Sri Lanka', cur: 'LKR' },
  { c: 'MV', n: 'Maldives', cur: 'USD' }, { c: 'NP', n: 'Nepal', cur: 'NPR' }, { c: 'AE', n: 'United Arab Emirates', cur: 'AED' },
  { c: 'TR', n: 'Turkey', cur: 'TRY' }, { c: 'AU', n: 'Australia', cur: 'AUD' }, { c: 'NZ', n: 'New Zealand', cur: 'NZD' },
  { c: 'GB', n: 'United Kingdom', cur: 'GBP' }, { c: 'FR', n: 'France', cur: 'EUR' }, { c: 'IT', n: 'Italy', cur: 'EUR' },
  { c: 'DE', n: 'Germany', cur: 'EUR' }, { c: 'ES', n: 'Spain', cur: 'EUR' }, { c: 'NL', n: 'Netherlands', cur: 'EUR' },
  { c: 'AT', n: 'Austria', cur: 'EUR' }, { c: 'PT', n: 'Portugal', cur: 'EUR' }, { c: 'GR', n: 'Greece', cur: 'EUR' },
  { c: 'FI', n: 'Finland', cur: 'EUR' }, { c: 'IE', n: 'Ireland', cur: 'EUR' }, { c: 'CH', n: 'Switzerland', cur: 'CHF' },
  { c: 'NO', n: 'Norway', cur: 'NOK' }, { c: 'SE', n: 'Sweden', cur: 'SEK' }, { c: 'DK', n: 'Denmark', cur: 'DKK' },
  { c: 'IS', n: 'Iceland', cur: 'ISK' }, { c: 'CZ', n: 'Czechia', cur: 'CZK' }, { c: 'US', n: 'United States', cur: 'USD' },
  { c: 'CA', n: 'Canada', cur: 'CAD' }, { c: 'MX', n: 'Mexico', cur: 'MXN' }, { c: 'EG', n: 'Egypt', cur: 'EGP' },
  { c: 'ZA', n: 'South Africa', cur: 'ZAR' }, { c: 'SA', n: 'Saudi Arabia', cur: 'SAR' }, { c: 'QA', n: 'Qatar', cur: 'QAR' }
];
// Hours ahead of UTC for common airports (places without daylight saving), used for calendar times and check-in reminders.
export const AIRPORT_UTC = {
  SIN: 8, KUL: 8, PEN: 8, BKI: 8, LGK: 8, JHB: 8, KCH: 8, CGK: 7, DPS: 8, SUB: 7, BKK: 7, DMK: 7, HKT: 7, CNX: 7, USM: 7, KBV: 7,
  SGN: 7, HAN: 7, DAD: 7, CXR: 7, PQC: 7, MNL: 8, CEB: 8, MPH: 8, HKG: 8, MFM: 8, TPE: 8, TSA: 8, KHH: 8, RMQ: 8,
  PVG: 8, SHA: 8, PEK: 8, PKX: 8, CAN: 8, SZX: 8, CTU: 8, TFU: 8, XIY: 8, KMG: 8, HGH: 8, CKG: 8, XMN: 8, NKG: 8, WUH: 8, SYX: 8, TAO: 8,
  NRT: 9, HND: 9, KIX: 9, ITM: 9, NGO: 9, FUK: 9, CTS: 9, OKA: 9, HIJ: 9, SDJ: 9, KOJ: 9, KMQ: 9,
  ICN: 9, GMP: 9, CJU: 9, PUS: 9, TAE: 9, PNH: 7, REP: 7, KTI: 7, SAI: 7, RGN: 6.5, VTE: 7, LPQ: 7, BWN: 8,
  DEL: 5.5, BOM: 5.5, BLR: 5.5, MAA: 5.5, CMB: 5.5, MLE: 5, KTM: 5.75, DXB: 4, AUH: 4, DOH: 3, RUH: 3, JED: 3, IST: 3, PER: 8
};
