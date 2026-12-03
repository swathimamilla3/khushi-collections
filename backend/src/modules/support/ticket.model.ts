import { model, Schema, type Types } from 'mongoose';

export const TICKET_STATUSES = ['open', 'in-progress', 'resolved', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export interface SupportTicket {
  _id: Types.ObjectId;
  ticketNumber: string;
  customer: Types.ObjectId | null;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status: TicketStatus;
  adminNote: string;
  createdAt: Date;
}

const string = { type: String, default: '' };

const schema = new Schema<SupportTicket>(
  {
    ticketNumber: { type: String, required: true },
    customer: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    name: { type: String, required: true },
    email: string,
    phone: string,
    subject: { type: String, required: true },
    message: { type: String, required: true },
    status: { type: String, enum: TICKET_STATUSES, required: true, default: 'open' },
    adminNote: string,
  },
  { timestamps: true },
);

schema.index({ ticketNumber: 1 }, { unique: true });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ status: 1, createdAt: -1, _id: -1 });
schema.index({ email: 1 });
schema.index({ customer: 1 });

export const TicketModel = model('SupportTicket', schema);
