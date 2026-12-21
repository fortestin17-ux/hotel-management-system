/**
 * Hotel Management System - Domain Type Definitions
 */

export type PropertyType = 
  | 'luxury_resort'
  | 'boutique_hotel'
  | 'serviced_apartments'
  | 'alpine_lodge'
  | 'glamping_resort';

export interface Property {
  id: string;
  /** The organisation (hotel business) that owns this property. Set when loaded from the database. */
  organisationId?: string;
  name: string;
  code: string;
  type: PropertyType;
  tagline: string;
  location: string;
  address: string;
  state: string;
  timeZone: string; // e.g., 'Australia/Sydney'
  /** Australian Business Number printed on tax invoices; omitted when not configured. */
  abn?: string;
  /** Registered business name printed on tax invoices; omitted when not configured. */
  legalName?: string;
  currency: 'AUD';
  description: string;
  heroImage: string;
  galleryImages: string[];
  rating: number;
  reviewCount: number;
  checkInTime: string; // e.g. "14:00"
  checkOutTime: string; // e.g. "10:00"
  phone: string;
  email: string;
  amenities: string[];
}

export interface BedConfiguration {
  king?: number;
  queen?: number;
  single?: number;
  sofaBed?: number;
}

export interface RoomType {
  id: string;
  propertyId: string;
  name: string;
  code: string; // e.g. 'OVR-STE'
  category: 'Suite' | 'Villa' | 'Studio' | 'Deluxe' | 'Chalet';
  description: string;
  basePriceAUD: number;
  maxAdults: number;
  maxChildren: number;
  sizeSqm: number;
  bedConfig: BedConfiguration;
  amenities: string[];
  image: string;
  totalUnitsCount: number;
}

export type HousekeepingStatus = 'clean' | 'dirty' | 'in_cleaning' | 'inspected' | 'out_of_service';

export interface RoomUnit {
  id: string;
  propertyId: string;
  roomTypeId: string;
  roomNumber: string; // e.g. "101", "Villa 4"
  floor: string;
  building?: string;
  status: HousekeepingStatus;
  notes?: string;
  assignedHousekeeper?: string;
  lastCleanedAt?: string;
}

export type BookingStatus = 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show';
export type PaymentStatus = 'pending' | 'deposit_paid' | 'paid' | 'refunded';

/**
 * One payment attempt on a booking in the offline/demo store (the database keeps
 * its own ledger). `simulated` marks a fake card charge made by the demo checkout:
 * it counts towards the folio like a real payment but is always labelled as fake.
 */
export interface PaymentEntry {
  id: string;
  at: string;
  amountAUD: number;
  method: string;
  simulated: boolean;
  status: 'succeeded' | 'failed';
  /** Why a failed attempt failed, e.g. 'declined'. */
  note?: string;
}
export type BookingSource = 'Direct Website' | 'Booking.com' | 'Expedia' | 'Airbnb' | 'Phone/Walk-in';

export interface OptionalService {
  id: string;
  name: string;
  description: string;
  costAUD: number;
  perPerson?: boolean;
  perNight?: boolean;
}

export interface Reservation {
  id: string;
  referenceNumber: string; // e.g. "VEL-89214"
  propertyId: string;
  roomTypeId: string;
  roomUnitId: string; // assigned physical room ID
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  guestCount: {
    adults: number;
    children: number;
  };
  checkInDate: string; // ISO format 'YYYY-MM-DD' (inclusive)
  checkOutDate: string; // ISO format 'YYYY-MM-DD' (exclusive)
  totalNights: number;
  baseRatePerNightAUD: number;
  totalPriceAUD: number;
  depositPaidAUD: number;
  paymentStatus: PaymentStatus;
  /** Offline/demo store only: the payment attempts behind depositPaidAUD. */
  payments?: PaymentEntry[];
  bookingStatus: BookingStatus;
  bookingSource: BookingSource;
  optionalServices: OptionalService[];
  specialRequests?: string;
  notes?: string;
  createdAt: string;
  checkedInAt?: string;
  checkedOutAt?: string;
  /** When the booking was cancelled (ISO); set by the database. */
  cancelledAt?: string;
  /** Why it was cancelled when the system did it, e.g. 'expired_no_deposit'. */
  cancelReason?: string;
  /** Fee kept on cancellation, saved from the ledger. 0 when none. */
  cancellationFeeAUD?: number;
}

export interface HousekeepingTask {
  id: string;
  propertyId: string;
  roomUnitId: string;
  roomNumber: string;
  housekeeperName: string;
  taskType: 'full_clean' | 'stayover_clean' | 'deep_clean' | 'inspection';
  priority: 'high' | 'medium' | 'low';
  status: 'pending' | 'in_progress' | 'completed';
  reportedIssues?: string;
  updatedAt: string;
}

export interface SeasonalRatePlan {
  id: string;
  propertyId: string;
  roomTypeId: string;
  name: string; // e.g. "Peak Summer Surcharge"
  startDate: string;
  endDate: string;
  multiplier: number; // e.g. 1.25 for +25%
  minStayNights: number;
}

export type UserRole = 
  | 'customer' 
  | 'admin' 
  | 'reception' 
  | 'housekeeping' 
  | 'accounts'
  | 'manager' 
  | 'owner';

export interface UserSession {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  portal: 'customer' | 'admin';
  organizationId?: string;
  avatarUrl?: string;
}

