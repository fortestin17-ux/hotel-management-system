import { Property, RoomType, RoomUnit, Reservation, HousekeepingTask, SeasonalRatePlan, OptionalService } from '../types/hotel';
import { hero_coastal_resort, room_ocean_suite, room_timber_chalet, room_boutique_deluxe, property_alpine_lodge, amenity_spa_wellness } from '../assets/images';

export const INITIAL_PROPERTIES: Property[] = [
  {
    id: 'prop_coastal',
    name: 'Sample Coastal Resort & Spa',
    code: 'VCR-BYRON',
    type: 'luxury_resort',
    tagline: 'Refined oceanfront sanctuary on Wategos Beach',
    location: 'Byron Bay, New South Wales',
    address: '14 Lighthouse Road, Byron Bay NSW 2481',
    state: 'NSW',
    timeZone: 'Australia/Sydney',
    currency: 'AUD',
    description: 'An architectural coastal haven overlooking the Pacific Ocean. Features private infinity pools, wellness bathhouse, organic culinary dining, and direct beach access.',
    heroImage: hero_coastal_resort,
    galleryImages: [
      hero_coastal_resort,
      room_ocean_suite,
      amenity_spa_wellness,
      room_boutique_deluxe
    ],
    rating: 4.94,
    reviewCount: 382,
    checkInTime: '15:00',
    checkOutTime: '11:00',
    phone: '+61 2 6685 9100',
    email: 'stay.byron@sample.com.au',
    amenities: [
      'Infinity Pool',
      'Thermal Day Spa',
      'Private Beach Path',
      'Valet Parking',
      'Sub-Zero Bar',
      'Helipad',
      'Concierge Service',
      'Free High-Speed Wi-Fi'
    ]
  },
  {
    id: 'prop_alpine',
    name: 'Sample Alpine Lodge & Chalets',
    code: 'VAL-SNOWY',
    type: 'alpine_lodge',
    tagline: 'Luxury timber & stone mountain chalets in Thredbo Valley',
    location: 'Thredbo, Snowy Mountains, NSW',
    address: '88 Friday Drive, Thredbo Village NSW 2625',
    state: 'NSW',
    timeZone: 'Australia/Sydney',
    currency: 'AUD',
    description: 'Secluded mountain retreats surrounded by snow gums and granite peaks. Features open fireplace lounges, heated ski lockers, private outdoor cedar hot tubs, and panoramic mountain views.',
    heroImage: property_alpine_lodge,
    galleryImages: [
      property_alpine_lodge,
      room_timber_chalet,
      amenity_spa_wellness,
      room_boutique_deluxe
    ],
    rating: 4.89,
    reviewCount: 246,
    checkInTime: '14:00',
    checkOutTime: '10:00',
    phone: '+61 2 6457 8200',
    email: 'stay.thredbo@sample.com.au',
    amenities: [
      'Heated Ski Storage & Boot Dryers',
      'Cedar Hot Tubs',
      'Open Stone Fireplaces',
      'Underground Heated Parking',
      'Whisky & Wine Lounge',
      'Sauna & Cold Plunge',
      'Shuttle to Ski Lifts'
    ]
  }
];

export const INITIAL_ROOM_TYPES: RoomType[] = [
  // Byron Bay Coastal Resort Room Types
  {
    id: 'rt_ocean_suite',
    propertyId: 'prop_coastal',
    name: 'Ocean View Pavilion Suite',
    code: 'OVR-STE',
    category: 'Suite',
    description: 'Expansive 85sqm suite featuring floor-to-ceiling glass, private teak deck, king bed, freestanding stone bathtub, and unobstructed Pacific Ocean views.',
    basePriceAUD: 890,
    maxAdults: 2,
    maxChildren: 1,
    sizeSqm: 85,
    bedConfig: { king: 1 },
    amenities: ['Ocean View Deck', 'Stone Bathtub', 'Nespresso Virtuo', 'Bose Soundbar', 'Pillow Menu', 'Custom Linen Bathrobes'],
    image: room_ocean_suite,
    totalUnitsCount: 6
  },
  {
    id: 'rt_deluxe_garden',
    propertyId: 'prop_coastal',
    name: 'Subtropical Garden Deluxe Room',
    code: 'GDN-DLX',
    category: 'Deluxe',
    description: 'Peaceful 55sqm luxury sanctuary surrounded by lush rainforest foliage, custom timber cabinetry, and private courtyard.',
    basePriceAUD: 560,
    maxAdults: 2,
    maxChildren: 1,
    sizeSqm: 55,
    bedConfig: { king: 1 },
    amenities: ['Private Rain Courtyard', 'Double Rain Shower', 'Minibar with Local Artisanal Treats', 'Smart TV'],
    image: room_boutique_deluxe,
    totalUnitsCount: 8
  },
  {
    id: 'rt_cliffside_villa',
    propertyId: 'prop_coastal',
    name: 'Cliffside Plunge Pool Villa',
    code: 'VIL-PLG',
    category: 'Villa',
    description: 'Ultimate privacy in a 130sqm two-tier residence with private heated plunge pool, indoor-outdoor dining, and dedicated butler service.',
    basePriceAUD: 1650,
    maxAdults: 4,
    maxChildren: 2,
    sizeSqm: 130,
    bedConfig: { king: 2 },
    amenities: ['Private Heated Plunge Pool', 'Dedicated Butler', 'Sub-Zero Wine Fridge', 'Outdoor Fire Pit', 'Full Kitchenette'],
    image: hero_coastal_resort,
    totalUnitsCount: 4
  },

  // Alpine Lodge Room Types
  {
    id: 'rt_timber_chalet',
    propertyId: 'prop_alpine',
    name: 'Grand Timber Chalet',
    code: 'CHL-GND',
    category: 'Chalet',
    description: 'Cozy two-bedroom mountain residence with stone wood-burning fireplace, cathedral timber ceilings, private cedar hot tub, and ski storage.',
    basePriceAUD: 1100,
    maxAdults: 4,
    maxChildren: 2,
    sizeSqm: 110,
    bedConfig: { king: 1, single: 2 },
    amenities: ['Stone Wood Fireplace', 'Cedar Hot Tub', 'Heated Ski Boot Rack', 'Mountain Sunset Balcony', 'Dyson Airwrap'],
    image: room_timber_chalet,
    totalUnitsCount: 6
  },
  {
    id: 'rt_alpine_studio',
    propertyId: 'prop_alpine',
    name: 'Alpine Panorama Studio',
    code: 'STU-PAN',
    category: 'Studio',
    description: 'Intimate mountain studio featuring warm oak walls, heated stone floors, king bed, and private balcony overlooking snow peaks.',
    basePriceAUD: 440,
    maxAdults: 2,
    maxChildren: 0,
    sizeSqm: 45,
    bedConfig: { king: 1 },
    amenities: ['Heated Bathroom Floor', 'Espresso Machine', 'Ski Equipment Drying Closet', 'Private Balcony'],
    image: property_alpine_lodge,
    totalUnitsCount: 8
  }
];

export const INITIAL_ROOM_UNITS: RoomUnit[] = [
  // Byron Bay Ocean Suite Units (6 units: R101 - R106)
  { id: 'ru_101', propertyId: 'prop_coastal', roomTypeId: 'rt_ocean_suite', roomNumber: '101', floor: 'Level 1', status: 'clean' },
  { id: 'ru_102', propertyId: 'prop_coastal', roomTypeId: 'rt_ocean_suite', roomNumber: '102', floor: 'Level 1', status: 'dirty' },
  { id: 'ru_103', propertyId: 'prop_coastal', roomTypeId: 'rt_ocean_suite', roomNumber: '103', floor: 'Level 1', status: 'inspected' },
  { id: 'ru_104', propertyId: 'prop_coastal', roomTypeId: 'rt_ocean_suite', roomNumber: '104', floor: 'Level 1', status: 'clean' },
  { id: 'ru_105', propertyId: 'prop_coastal', roomTypeId: 'rt_ocean_suite', roomNumber: '105', floor: 'Level 2', status: 'in_cleaning' },
  { id: 'ru_106', propertyId: 'prop_coastal', roomTypeId: 'rt_ocean_suite', roomNumber: '106', floor: 'Level 2', status: 'clean' },

  // Byron Bay Garden Deluxe Units (8 units: R201 - R208)
  { id: 'ru_201', propertyId: 'prop_coastal', roomTypeId: 'rt_deluxe_garden', roomNumber: '201', floor: 'Ground Floor', status: 'clean' },
  { id: 'ru_202', propertyId: 'prop_coastal', roomTypeId: 'rt_deluxe_garden', roomNumber: '202', floor: 'Ground Floor', status: 'dirty' },
  { id: 'ru_203', propertyId: 'prop_coastal', roomTypeId: 'rt_deluxe_garden', roomNumber: '203', floor: 'Ground Floor', status: 'clean' },
  { id: 'ru_204', propertyId: 'prop_coastal', roomTypeId: 'rt_deluxe_garden', roomNumber: '204', floor: 'Ground Floor', status: 'inspected' },
  { id: 'ru_205', propertyId: 'prop_coastal', roomTypeId: 'rt_deluxe_garden', roomNumber: '205', floor: 'Ground Floor', status: 'clean' },
  { id: 'ru_206', propertyId: 'prop_coastal', roomTypeId: 'rt_deluxe_garden', roomNumber: '206', floor: 'Ground Floor', status: 'out_of_service', notes: 'Bathroom tile maintenance' },
  { id: 'ru_207', propertyId: 'prop_coastal', roomTypeId: 'rt_deluxe_garden', roomNumber: '207', floor: 'Ground Floor', status: 'dirty' },
  { id: 'ru_208', propertyId: 'prop_coastal', roomTypeId: 'rt_deluxe_garden', roomNumber: '208', floor: 'Ground Floor', status: 'clean' },

  // Byron Bay Cliffside Villas (4 units: Villa 1 - Villa 4)
  { id: 'ru_v1', propertyId: 'prop_coastal', roomTypeId: 'rt_cliffside_villa', roomNumber: 'Villa 1', floor: 'Cliff Crest', status: 'inspected' },
  { id: 'ru_v2', propertyId: 'prop_coastal', roomTypeId: 'rt_cliffside_villa', roomNumber: 'Villa 2', floor: 'Cliff Crest', status: 'clean' },
  { id: 'ru_v3', propertyId: 'prop_coastal', roomTypeId: 'rt_cliffside_villa', roomNumber: 'Villa 3', floor: 'Cliff Crest', status: 'dirty' },
  { id: 'ru_v4', propertyId: 'prop_coastal', roomTypeId: 'rt_cliffside_villa', roomNumber: 'Villa 4', floor: 'Cliff Crest', status: 'clean' },

  // Alpine Lodge Timber Chalets (6 units: Chalet 1 - Chalet 6)
  { id: 'ru_c1', propertyId: 'prop_alpine', roomTypeId: 'rt_timber_chalet', roomNumber: 'Chalet 101', floor: 'Alpine West', status: 'inspected' },
  { id: 'ru_c2', propertyId: 'prop_alpine', roomTypeId: 'rt_timber_chalet', roomNumber: 'Chalet 102', floor: 'Alpine West', status: 'clean' },
  { id: 'ru_c3', propertyId: 'prop_alpine', roomTypeId: 'rt_timber_chalet', roomNumber: 'Chalet 103', floor: 'Alpine West', status: 'dirty' },
  { id: 'ru_c4', propertyId: 'prop_alpine', roomTypeId: 'rt_timber_chalet', roomNumber: 'Chalet 104', floor: 'Alpine East', status: 'in_cleaning' },
  { id: 'ru_c5', propertyId: 'prop_alpine', roomTypeId: 'rt_timber_chalet', roomNumber: 'Chalet 105', floor: 'Alpine East', status: 'clean' },
  { id: 'ru_c6', propertyId: 'prop_alpine', roomTypeId: 'rt_timber_chalet', roomNumber: 'Chalet 106', floor: 'Alpine East', status: 'clean' },

  // Alpine Lodge Studios (8 units: Studio 301 - Studio 308)
  { id: 'ru_s301', propertyId: 'prop_alpine', roomTypeId: 'rt_alpine_studio', roomNumber: 'Studio 301', floor: 'Lodge Level 3', status: 'clean' },
  { id: 'ru_s302', propertyId: 'prop_alpine', roomTypeId: 'rt_alpine_studio', roomNumber: 'Studio 302', floor: 'Lodge Level 3', status: 'inspected' },
  { id: 'ru_s303', propertyId: 'prop_alpine', roomTypeId: 'rt_alpine_studio', roomNumber: 'Studio 303', floor: 'Lodge Level 3', status: 'dirty' },
  { id: 'ru_s304', propertyId: 'prop_alpine', roomTypeId: 'rt_alpine_studio', roomNumber: 'Studio 304', floor: 'Lodge Level 3', status: 'clean' },
  { id: 'ru_s305', propertyId: 'prop_alpine', roomTypeId: 'rt_alpine_studio', roomNumber: 'Studio 305', floor: 'Lodge Level 3', status: 'clean' },
  { id: 'ru_s306', propertyId: 'prop_alpine', roomTypeId: 'rt_alpine_studio', roomNumber: 'Studio 306', floor: 'Lodge Level 3', status: 'out_of_service', notes: 'Fireplace flue maintenance' },
  { id: 'ru_s307', propertyId: 'prop_alpine', roomTypeId: 'rt_alpine_studio', roomNumber: 'Studio 307', floor: 'Lodge Level 3', status: 'clean' },
  { id: 'ru_s308', propertyId: 'prop_alpine', roomTypeId: 'rt_alpine_studio', roomNumber: 'Studio 308', floor: 'Lodge Level 3', status: 'dirty' }
];

export const OPTIONAL_SERVICES: OptionalService[] = [
  { id: 'opt_champagne', name: 'Veuve Clicquot & Artisan Oyster Basket', description: 'Chilled Veuve Clicquot NV Champagne & 1 dozen fresh Sydney Rock oysters on arrival.', costAUD: 165 },
  { id: 'opt_breakfast', name: 'Gourmet Organic Farmhouse Breakfast', description: 'Daily chef-cooked organic breakfast delivered to room or served at poolside terrace.', costAUD: 45, perPerson: true, perNight: true },
  { id: 'opt_spa_pass', name: 'Thermal Bathhouse & Day Spa Unlimited Pass', description: 'Access to mineral hot tubs, sauna, cold plunge, and hydrotherapy pool.', costAUD: 85, perPerson: true },
  { id: 'opt_transfer', name: 'Luxury Tesla Airport Transfer (Return)', description: 'Private chauffeur transfer to/from Ballina Byron (BNK) or Gold Coast (OOL) airport.', costAUD: 190 },
  { id: 'opt_late_checkout', name: 'Guaranteed 2:00 PM Late Check-out', description: 'Extend stay until 2:00 PM with complimentary afternoon tea.', costAUD: 95 }
];

// Helper to construct dynamic date strings relative to today
const getRelativeDateStr = (offsetDays: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split('T')[0];
};

export const INITIAL_RESERVATIONS: Reservation[] = [
  // In-house reservations (checked_in)
  {
    id: 'res_101',
    referenceNumber: 'VEL-88201',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_ocean_suite',
    roomUnitId: 'ru_101',
    guestName: 'Harrison Vance',
    guestEmail: 'harrison.vance@sydneycapital.com.au',
    guestPhone: '+61 412 899 301',
    guestCount: { adults: 2, children: 0 },
    checkInDate: getRelativeDateStr(-2),
    checkOutDate: getRelativeDateStr(2),
    totalNights: 4,
    baseRatePerNightAUD: 890,
    totalPriceAUD: 3560,
    depositPaidAUD: 3560,
    paymentStatus: 'paid',
    bookingStatus: 'checked_in',
    bookingSource: 'Direct Website',
    optionalServices: [OPTIONAL_SERVICES[0], OPTIONAL_SERVICES[1]],
    specialRequests: 'Anniversary celebration - chilled champagne in room upon arrival.',
    createdAt: getRelativeDateStr(-25),
    checkedInAt: `${getRelativeDateStr(-2)} 15:10`
  },
  {
    id: 'res_102',
    referenceNumber: 'VEL-88202',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_deluxe_garden',
    roomUnitId: 'ru_201',
    guestName: 'Matilda Sterling',
    guestEmail: 'matilda.sterling@designhouse.com.au',
    guestPhone: '+61 403 771 902',
    guestCount: { adults: 2, children: 1 },
    checkInDate: getRelativeDateStr(-1),
    checkOutDate: getRelativeDateStr(3),
    totalNights: 4,
    baseRatePerNightAUD: 560,
    totalPriceAUD: 2240,
    depositPaidAUD: 1120,
    paymentStatus: 'deposit_paid',
    bookingStatus: 'checked_in',
    bookingSource: 'Booking.com',
    optionalServices: [OPTIONAL_SERVICES[1]],
    notes: 'Guest requested extra pillows.',
    createdAt: getRelativeDateStr(-12),
    checkedInAt: `${getRelativeDateStr(-1)} 16:30`
  },
  {
    id: 'res_103',
    referenceNumber: 'VEL-88203',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_cliffside_villa',
    roomUnitId: 'ru_v1',
    guestName: 'Dr. Alistair MacLeod',
    guestEmail: 'a.macleod@melbournehealth.org.au',
    guestPhone: '+61 418 220 540',
    guestCount: { adults: 4, children: 0 },
    checkInDate: getRelativeDateStr(-3),
    checkOutDate: getRelativeDateStr(1),
    totalNights: 4,
    baseRatePerNightAUD: 1650,
    totalPriceAUD: 6600,
    depositPaidAUD: 6600,
    paymentStatus: 'paid',
    bookingStatus: 'checked_in',
    bookingSource: 'Direct Website',
    optionalServices: [OPTIONAL_SERVICES[2], OPTIONAL_SERVICES[3]],
    createdAt: getRelativeDateStr(-40),
    checkedInAt: `${getRelativeDateStr(-3)} 14:45`
  },

  // Arrivals Today (checkInDate == today, confirmed)
  {
    id: 'res_104',
    referenceNumber: 'VEL-88204',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_ocean_suite',
    roomUnitId: 'ru_103',
    guestName: 'Sophie & Liam Bennett',
    guestEmail: 'sophie.bennett@architects.au',
    guestPhone: '+61 409 661 289',
    guestCount: { adults: 2, children: 0 },
    checkInDate: getRelativeDateStr(0),
    checkOutDate: getRelativeDateStr(4),
    totalNights: 4,
    baseRatePerNightAUD: 890,
    totalPriceAUD: 3560,
    depositPaidAUD: 3560,
    paymentStatus: 'paid',
    bookingStatus: 'confirmed',
    bookingSource: 'Direct Website',
    optionalServices: [OPTIONAL_SERVICES[4]],
    specialRequests: 'Arriving estimated 4:00 PM via Gold Coast Airport.',
    createdAt: getRelativeDateStr(-15)
  },
  {
    id: 'res_105',
    referenceNumber: 'VEL-88205',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_deluxe_garden',
    roomUnitId: 'ru_204',
    guestName: 'Marcus Thorne',
    guestEmail: 'marcus@thorne-logistics.com.au',
    guestPhone: '+61 421 990 112',
    guestCount: { adults: 1, children: 0 },
    checkInDate: getRelativeDateStr(0),
    checkOutDate: getRelativeDateStr(2),
    totalNights: 2,
    baseRatePerNightAUD: 560,
    totalPriceAUD: 1120,
    depositPaidAUD: 560,
    paymentStatus: 'deposit_paid',
    bookingStatus: 'confirmed',
    bookingSource: 'Expedia',
    optionalServices: [],
    createdAt: getRelativeDateStr(-8)
  },

  // Departures Today (checkOutDate == today, checked_in -> pending check_out)
  {
    id: 'res_106',
    referenceNumber: 'VEL-88206',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_ocean_suite',
    roomUnitId: 'ru_104',
    guestName: 'Eleanor Vance',
    guestEmail: 'eleanor.vance@gmail.com',
    guestPhone: '+61 404 112 450',
    guestCount: { adults: 2, children: 0 },
    checkInDate: getRelativeDateStr(-3),
    checkOutDate: getRelativeDateStr(0),
    totalNights: 3,
    baseRatePerNightAUD: 890,
    totalPriceAUD: 2670,
    depositPaidAUD: 2670,
    paymentStatus: 'paid',
    bookingStatus: 'checked_in',
    bookingSource: 'Direct Website',
    optionalServices: [],
    createdAt: getRelativeDateStr(-20),
    checkedInAt: `${getRelativeDateStr(-3)} 15:00`
  },

  // Upcoming Stays
  {
    id: 'res_107',
    referenceNumber: 'VEL-88207',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_ocean_suite',
    roomUnitId: 'ru_106',
    guestName: 'Clara Oswald',
    guestEmail: 'clara.oswald@bbc.co.uk',
    guestPhone: '+44 7700 900077',
    guestCount: { adults: 2, children: 0 },
    checkInDate: getRelativeDateStr(1),
    checkOutDate: getRelativeDateStr(5),
    totalNights: 4,
    baseRatePerNightAUD: 890,
    totalPriceAUD: 3560,
    depositPaidAUD: 3560,
    paymentStatus: 'paid',
    bookingStatus: 'confirmed',
    bookingSource: 'Direct Website',
    optionalServices: [OPTIONAL_SERVICES[0]],
    createdAt: getRelativeDateStr(-10)
  },
  {
    id: 'res_108',
    referenceNumber: 'VEL-88208',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_cliffside_villa',
    roomUnitId: 'ru_v2',
    guestName: 'Julian & Tessa Drake',
    guestEmail: 'julian.drake@drakelaw.com.au',
    guestPhone: '+61 411 334 890',
    guestCount: { adults: 4, children: 1 },
    checkInDate: getRelativeDateStr(2),
    checkOutDate: getRelativeDateStr(7),
    totalNights: 5,
    baseRatePerNightAUD: 1650,
    totalPriceAUD: 8250,
    depositPaidAUD: 4125,
    paymentStatus: 'deposit_paid',
    bookingStatus: 'confirmed',
    bookingSource: 'Direct Website',
    optionalServices: [OPTIONAL_SERVICES[1], OPTIONAL_SERVICES[3]],
    createdAt: getRelativeDateStr(-18)
  },
  {
    id: 'res_109',
    referenceNumber: 'VEL-88209',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_deluxe_garden',
    roomUnitId: 'ru_205',
    guestName: 'Oliver Hawke',
    guestEmail: 'oliver@hawke.net.au',
    guestPhone: '+61 432 881 002',
    guestCount: { adults: 2, children: 0 },
    checkInDate: getRelativeDateStr(3),
    checkOutDate: getRelativeDateStr(6),
    totalNights: 3,
    baseRatePerNightAUD: 560,
    totalPriceAUD: 1680,
    depositPaidAUD: 840,
    paymentStatus: 'deposit_paid',
    bookingStatus: 'confirmed',
    bookingSource: 'Airbnb',
    optionalServices: [],
    createdAt: getRelativeDateStr(-5)
  },

  // Alpine Lodge Reservations
  {
    id: 'res_alpine_01',
    referenceNumber: 'VEL-99101',
    propertyId: 'prop_alpine',
    roomTypeId: 'rt_timber_chalet',
    roomUnitId: 'ru_c1',
    guestName: 'Gareth & Fiona Hemsworth',
    guestEmail: 'gareth.h@alpineventures.com.au',
    guestPhone: '+61 419 778 301',
    guestCount: { adults: 4, children: 2 },
    checkInDate: getRelativeDateStr(-1),
    checkOutDate: getRelativeDateStr(4),
    totalNights: 5,
    baseRatePerNightAUD: 1100,
    totalPriceAUD: 5500,
    depositPaidAUD: 5500,
    paymentStatus: 'paid',
    bookingStatus: 'checked_in',
    bookingSource: 'Direct Website',
    optionalServices: [],
    createdAt: getRelativeDateStr(-30),
    checkedInAt: `${getRelativeDateStr(-1)} 14:15`
  },
  {
    id: 'res_alpine_02',
    referenceNumber: 'VEL-99102',
    propertyId: 'prop_alpine',
    roomTypeId: 'rt_alpine_studio',
    roomUnitId: 'ru_s301',
    guestName: 'Samantha Knox',
    guestEmail: 'sam.knox@photography.com.au',
    guestPhone: '+61 405 229 104',
    guestCount: { adults: 2, children: 0 },
    checkInDate: getRelativeDateStr(0),
    checkOutDate: getRelativeDateStr(3),
    totalNights: 3,
    baseRatePerNightAUD: 440,
    totalPriceAUD: 1320,
    depositPaidAUD: 1320,
    paymentStatus: 'paid',
    bookingStatus: 'confirmed',
    bookingSource: 'Booking.com',
    optionalServices: [],
    createdAt: getRelativeDateStr(-14)
  }
];

export const INITIAL_HOUSEKEEPING_TASKS: HousekeepingTask[] = [
  {
    id: 'hk_1',
    propertyId: 'prop_coastal',
    roomUnitId: 'ru_102',
    roomNumber: '102',
    housekeeperName: 'Sarah Jenkins',
    taskType: 'full_clean',
    priority: 'high',
    status: 'pending',
    updatedAt: `${getRelativeDateStr(0)} 09:30`
  },
  {
    id: 'hk_2',
    propertyId: 'prop_coastal',
    roomUnitId: 'ru_105',
    roomNumber: '105',
    housekeeperName: 'Michael Rossi',
    taskType: 'stayover_clean',
    priority: 'medium',
    status: 'in_progress',
    updatedAt: `${getRelativeDateStr(0)} 10:15`
  },
  {
    id: 'hk_3',
    propertyId: 'prop_coastal',
    roomUnitId: 'ru_202',
    roomNumber: '202',
    housekeeperName: 'Elena Rostova',
    taskType: 'full_clean',
    priority: 'high',
    status: 'pending',
    updatedAt: `${getRelativeDateStr(0)} 08:45`
  },
  {
    id: 'hk_4',
    propertyId: 'prop_coastal',
    roomUnitId: 'ru_206',
    roomNumber: '206',
    housekeeperName: 'Maintenance Crew',
    taskType: 'deep_clean',
    priority: 'high',
    status: 'in_progress',
    reportedIssues: 'Tile sealing repair in walk-in shower.',
    updatedAt: `${getRelativeDateStr(0)} 07:00`
  },
  {
    id: 'hk_5',
    propertyId: 'prop_alpine',
    roomUnitId: 'ru_c3',
    roomNumber: 'Chalet 103',
    housekeeperName: 'Tom Callahan',
    taskType: 'full_clean',
    priority: 'high',
    status: 'pending',
    updatedAt: `${getRelativeDateStr(0)} 09:00`
  }
];

export const INITIAL_SEASONAL_RATES: SeasonalRatePlan[] = [
  {
    id: 'sp_summer',
    propertyId: 'prop_coastal',
    roomTypeId: 'rt_ocean_suite',
    name: 'Byron Summer Peak Season Surcharge',
    startDate: getRelativeDateStr(-10),
    endDate: getRelativeDateStr(45),
    multiplier: 1.25,
    minStayNights: 3
  },
  {
    id: 'sp_snow_season',
    propertyId: 'prop_alpine',
    roomTypeId: 'rt_timber_chalet',
    name: 'Snowy Peak Ski Surcharge',
    startDate: getRelativeDateStr(-20),
    endDate: getRelativeDateStr(60),
    multiplier: 1.35,
    minStayNights: 3
  }
];
