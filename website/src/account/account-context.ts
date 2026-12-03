import { useOutletContext } from 'react-router';
import type { Customer } from './session';

export interface AccountContext {
  customer: Customer;
  leave: () => Promise<void>;
}

export const useAccount = () => useOutletContext<AccountContext>();
