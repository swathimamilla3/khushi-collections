import { apiRequest, noContent } from '@shared/api/client';
import { Reader } from '@shared/api/parse';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/** The server accepts exactly these. */
export const STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra',
  'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
] as const;

export interface AddressInput {
  recipient: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  label: string;
  isDefault: boolean;
}

export interface Address extends AddressInput {
  id: string;
}

function parseAddress(data: unknown): Address {
  const r = new Reader(data);
  return {
    id: r.string('id'), recipient: r.string('recipient'), phone: r.string('phone'), address: r.string('address'),
    city: r.string('city'), state: r.string('state'), pin: r.string('pin'), label: r.string('label'),
    isDefault: r.boolean('isDefault'),
  };
}

/** By customer, so that another account on this device never sees a cached list. */
const keyOf = (phone: string) => ['account', phone, 'addresses'];

export const useAddresses = (phone: string) =>
  useQuery({
    queryKey: keyOf(phone),
    queryFn: ({ signal }) =>
      apiRequest('/account/addresses', (data) => new Reader(data).list('items', parseAddress), { signal }),
  });

export function useSaveAddress(phone: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: AddressInput }) =>
      id === null
        ? apiRequest('/account/addresses', parseAddress, { method: 'POST', body: input })
        : apiRequest(`/account/addresses/${id}`, parseAddress, { method: 'PUT', body: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: keyOf(phone) }),
  });
}

export function useRemoveAddress(phone: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/account/addresses/${id}`, noContent, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: keyOf(phone) }),
  });
}
