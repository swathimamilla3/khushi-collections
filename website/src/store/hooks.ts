import { useSyncExternalStore } from 'react';
import { bag } from './bag';
import { wishlist } from './wishlist';

export const useBagLines = () => useSyncExternalStore(bag.subscribe, bag.lines);
export const useWishlistIds = () => useSyncExternalStore(wishlist.subscribe, wishlist.productIds);
