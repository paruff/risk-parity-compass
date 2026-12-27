import { fmt } from '../utils/finance';
import { C } from '../tokens';

// Less than half a cent either way is no change, and never "-$0.00".
export const isZero = dollars => Math.abs(dollars) < 0.005;
export const signed = dollars =>
  isZero(dollars) ? fmt.usd(0) : `${dollars > 0 ? '+' : '−'}${fmt.usd(Math.abs(dollars))}`;
export const colourOf = dollars =>
  isZero(dollars) ? C.onSurfaceSecondary : dollars > 0 ? C.positiveText : C.negativeText;
