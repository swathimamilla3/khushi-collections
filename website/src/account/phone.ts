/** The ten digits of an Indian mobile number, or null. */
export function tenDigits(input: string): string | null {
  const compact = input.replace(/[\s()-]/g, '');
  return /^(?:\+?91|0)?([6-9]\d{9})$/.exec(compact)?.[1] ?? null;
}

export const showPhone = (phone: string) => phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');

export { normalizeMobileInput } from '@shared/phone';
