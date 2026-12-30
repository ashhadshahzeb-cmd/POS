/** All money is held as integers in minor units (paisa). Rs. 1 = 100. */
export const MINOR = 100;
export const toMinor = (major: number) => Math.round(major * MINOR);
export const toMajor = (minor: number) => minor / MINOR;

/** Rounds to a whole rupee. Percentages and taxes never produce loose paisa on a bill. */
export const roundRupee = (minor: number) => Math.round(minor / MINOR) * MINOR;

const nf = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export const money = (minor: number, currency = "Rs.") =>
  `${minor < 0 ? "-" : ""}${currency} ${nf.format(Math.abs(minor) / MINOR)}`;
export const moneyCompact = (minor: number) => (Math.abs(minor) < 1_000_000 ? nf.format(minor / MINOR) : compact.format(minor / MINOR));
export const num = (n: number) => nf.format(n);
