export type ItemType = 'blanket' | 'jacket' | 'sweater' | 'winter_kit';
export type DonationCondition = 'new' | 'gently_used' | 'used';
export type DonationStatus = 'active' | 'paused' | 'archived';

export interface Donation {
  id: string;
  itemType: ItemType;
  quantity: number;
  available: number;
  reserved: number;
  delivered: number;
  condition: DonationCondition;
  collectionPoint: string;
  donorName: string;
  notes: string;
  status: DonationStatus;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DonationSummary {
  totalListings: number;
  activeListings: number;
  itemsTotal: number;
  itemsAvailable: number;
  itemsReserved: number;
  itemsDelivered: number;
}

export interface DonationsResponse {
  donations: Donation[];
  count: number;
  summary: DonationSummary;
}

export interface DonationInput {
  itemType: ItemType;
  quantity: number;
  condition: DonationCondition;
  collectionPoint: string;
  donorName: string;
  notes?: string;
}

export interface DonationPatch {
  quantity?: number;
  condition?: DonationCondition;
  collectionPoint?: string;
  donorName?: string;
  notes?: string;
  status?: DonationStatus;
  updatedAt?: string;
}

export type RequestPriority = 'low' | 'medium' | 'high' | 'urgent';
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'partially_fulfilled' | 'fulfilled';

export interface RequestItem {
  itemType: ItemType;
  quantity: number;
  reserved: number;
  assigned: number;
  fulfilled: number;
}

export interface ShelterRequest {
  id: string;
  shelterName: string;
  location: string;
  priority: RequestPriority;
  status: RequestStatus;
  items: RequestItem[];
  notes: string;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RequestsResponse {
  requests: ShelterRequest[];
  count: number;
}

export interface RequestInput {
  shelterName: string;
  location: string;
  contactName: string;
  contactEmail?: string;
  priority: RequestPriority;
  items: Array<{ itemType: ItemType; quantity: number }>;
  notes?: string;
}

export type DeliveryStatus = 'available' | 'claimed' | 'picked_up' | 'in_transit' | 'delivered';
export type ManualDeliveryStatus = 'picked_up' | 'in_transit' | 'delivered';

export interface DeliveryItem {
  itemType: ItemType;
  quantity: number;
}

export interface Delivery {
  id: string;
  requestId: string;
  shelterName: string;
  destination: string;
  pickupPoint: string;
  items: DeliveryItem[];
  status: DeliveryStatus;
  claimedBy: { name: string } | null;
  claimedAt: string | null;
  deliveredAt: string | null;
  notes: string;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveriesResponse {
  deliveries: Delivery[];
  count: number;
}

export interface ClaimInput {
  volunteerName: string;
  volunteerContact?: string;
}

export interface ActivityEntry {
  id: string;
  type: string;
  message: string;
  actor: string;
  isSample: boolean;
  createdAt: string;
}

export interface ItemTypeStats {
  itemType: ItemType;
  collected: number;
  available: number;
  reserved: number;
  delivered: number;
  requested: number;
}

export interface DashboardStats {
  totals: {
    donations: number;
    itemsTotal: number;
    itemsAvailable: number;
    itemsReserved: number;
    itemsDelivered: number;
    requests: number;
    requestsPending: number;
    requestsApproved: number;
    requestsRejected: number;
    requestsPartiallyFulfilled: number;
    requestsFulfilled: number;
    deliveries: number;
    deliveriesAvailable: number;
    deliveriesInProgress: number;
    deliveriesCompleted: number;
    sheltersServed: number;
  };
  volunteers: { active: number };
  byItemType: ItemTypeStats[];
  recentActivity: ActivityEntry[];
  containsSampleData: boolean;
}
