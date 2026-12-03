import mongoose, { type ClientSession, type Types } from 'mongoose';
import { AppError } from '../../http/errors.js';
import { CustomerModel } from './customer.model.js';

/** Serialises the changes of one customer. Fails when the account no longer exists. */
export function changeCustomerData<T>(customer: Types.ObjectId, work: (session: ClientSession) => Promise<T>): Promise<T> {
  return mongoose.connection.transaction(async (session) => {
    const own = await CustomerModel.updateOne({ _id: customer }, { $inc: { revision: 1 } }, { session });
    if (own.matchedCount === 0) throw new AppError(401, 'SIGNED_OUT', 'Please sign in');
    return work(session);
  });
}
