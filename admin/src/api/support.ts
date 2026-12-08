import { apiRequest, noContent } from '@shared/api/client';
import { Reader, unexpected } from '@shared/api/parse';

export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export type TicketStatus = 'open' | 'in-progress' | 'resolved' | 'closed';

export interface AdminReviewItem {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  status: ReviewStatus;
  createdAt: string;
}

export interface AdminReviewListResponse {
  items: AdminReviewItem[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface AdminTicketItem {
  id: string;
  ticketNumber: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status: TicketStatus;
  adminNote: string;
  createdAt: string;
}

export interface AdminTicketListResponse {
  items: AdminTicketItem[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

function asReviewStatus(val: string): ReviewStatus {
  if (val === 'pending' || val === 'approved' || val === 'rejected') return val;
  throw unexpected();
}

function asTicketStatus(val: string): TicketStatus {
  if (val === 'open' || val === 'in-progress' || val === 'resolved' || val === 'closed') return val;
  throw unexpected();
}

function parseReviewItem(data: unknown): AdminReviewItem {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    productId: r.string('productId'),
    productName: r.string('productName'),
    productSlug: r.string('productSlug'),
    authorName: r.string('authorName'),
    rating: r.number('rating'),
    title: r.string('title'),
    comment: r.string('comment'),
    status: asReviewStatus(r.string('status')),
    createdAt: r.string('createdAt'),
  };
}

function parseReviewList(data: unknown): AdminReviewListResponse {
  const r = new Reader(data);
  return {
    items: r.list('items', parseReviewItem),
    page: r.number('page'),
    pageSize: r.number('pageSize'),
    total: r.number('total'),
    pageCount: r.number('pageCount'),
  };
}

function parseTicketItem(data: unknown): AdminTicketItem {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    ticketNumber: r.string('ticketNumber'),
    name: r.string('name'),
    email: r.string('email'),
    phone: r.string('phone'),
    subject: r.string('subject'),
    message: r.string('message'),
    status: asTicketStatus(r.string('status')),
    adminNote: r.string('adminNote'),
    createdAt: r.string('createdAt'),
  };
}

function parseTicketList(data: unknown): AdminTicketListResponse {
  const r = new Reader(data);
  return {
    items: r.list('items', parseTicketItem),
    page: r.number('page'),
    pageSize: r.number('pageSize'),
    total: r.number('total'),
    pageCount: r.number('pageCount'),
  };
}

export function fetchAdminReviews(
  params: { status?: string; rating?: string; search?: string; page?: number },
  signal?: AbortSignal,
) {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  if (params.rating) sp.set('rating', params.rating);
  if (params.search) sp.set('search', params.search);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  const qs = sp.toString();
  return apiRequest(`/admin/reviews${qs ? `?${qs}` : ''}`, parseReviewList, signal ? { signal } : {});
}

export function approveAdminReview(id: string) {
  return apiRequest(`/admin/reviews/${encodeURIComponent(id)}/approve`, () => undefined, { method: 'POST' });
}

export function rejectAdminReview(id: string) {
  return apiRequest(`/admin/reviews/${encodeURIComponent(id)}/reject`, () => undefined, { method: 'POST' });
}

export function deleteAdminReview(id: string) {
  return apiRequest(`/admin/reviews/${encodeURIComponent(id)}`, noContent, { method: 'DELETE' });
}

export function fetchAdminTickets(params: { status?: string; search?: string; page?: number }, signal?: AbortSignal) {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  if (params.search) sp.set('search', params.search);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  const qs = sp.toString();
  return apiRequest(`/admin/support/tickets${qs ? `?${qs}` : ''}`, parseTicketList, signal ? { signal } : {});
}

export function updateAdminTicket(id: string, body: { status: TicketStatus; adminNote: string }) {
  return apiRequest(`/admin/support/tickets/${encodeURIComponent(id)}`, parseTicketItem, { method: 'PATCH', body });
}
