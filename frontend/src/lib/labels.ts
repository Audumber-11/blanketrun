import type {
  DeliveryStatus,
  DonationCondition,
  DonationStatus,
  ItemType,
  ManualDeliveryStatus,
  RequestPriority,
  RequestStatus,
} from './types';

export const ITEM_TYPES: ItemType[] = ['blanket', 'jacket', 'sweater', 'winter_kit'];

export const ITEM_TYPE_LABELS: Record<ItemType, { one: string; many: string }> = {
  blanket: { one: 'blanket', many: 'blankets' },
  jacket: { one: 'jacket', many: 'jackets' },
  sweater: { one: 'sweater', many: 'sweaters' },
  winter_kit: { one: 'winter kit', many: 'winter kits' },
};

export const CONDITIONS: DonationCondition[] = ['new', 'gently_used', 'used'];

export const CONDITION_LABELS: Record<DonationCondition, string> = {
  new: 'New',
  gently_used: 'Gently used',
  used: 'Used',
};

export const DONATION_STATUSES: DonationStatus[] = ['active', 'paused', 'archived'];

export const DONATION_STATUS_LABELS: Record<DonationStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  archived: 'Archived',
};

export const MAX_QUANTITY = 10000;

export const REQUEST_PRIORITIES: RequestPriority[] = ['low', 'medium', 'high', 'urgent'];

export const REQUEST_PRIORITY_LABELS: Record<RequestPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export const REQUEST_STATUSES: RequestStatus[] = [
  'pending',
  'approved',
  'rejected',
  'partially_fulfilled',
  'fulfilled',
];

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  partially_fulfilled: 'Partially fulfilled',
  fulfilled: 'Fulfilled',
};

export const DELIVERY_STATUSES: DeliveryStatus[] = [
  'available',
  'claimed',
  'picked_up',
  'in_transit',
  'delivered',
];

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  available: 'Available',
  claimed: 'Claimed',
  picked_up: 'Picked up',
  in_transit: 'In transit',
  delivered: 'Delivered',
};

export const NEXT_DELIVERY_STATUS: Partial<Record<DeliveryStatus, ManualDeliveryStatus>> = {
  claimed: 'picked_up',
  picked_up: 'in_transit',
  in_transit: 'delivered',
};

export const NEXT_DELIVERY_ACTION: Record<ManualDeliveryStatus, string> = {
  picked_up: 'Mark picked up',
  in_transit: 'Start transit',
  delivered: 'Mark delivered',
};

export function itemCount(itemType: ItemType, quantity: number): string {
  const unit = ITEM_TYPE_LABELS[itemType];
  return `${quantity} ${quantity === 1 ? unit.one : unit.many}`;
}

export function itemLinesLabel(items: Array<{ itemType: ItemType; quantity: number }>): string {
  return items.map((item) => itemCount(item.itemType, item.quantity)).join(', ');
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}
