/**
 * Normalise what someone types or pastes into an Indian mobile field (which usually shows
 * a "+91" prefix) down to the bare 10-digit number: drops a pasted +91 / 91 / leading 0
 * and any spaces, dashes or brackets, and never trims a genuine 10-digit number that
 * happens to start with "91".
 *
 * Shared by every app (website, vendor, admin) via the "@shared" alias.
 */
export function normalizeMobileInput(input: string): string {
  const hadPlus = input.trimStart().startsWith('+');
  let digits = input.replace(/\D/g, '');
  if (hadPlus && digits.startsWith('91')) digits = digits.slice(2); // explicit +91 country code
  else if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2); // 91 + 10 digits
  else if (digits.length > 10 && digits.startsWith('0')) digits = digits.slice(1); // 0-prefixed local form
  return digits.slice(0, 10);
}
