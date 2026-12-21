import { TFunction } from 'i18next';

/**
 * Locale helpers for seeded catalogue content (property, room type, amenity).
 *
 * IMPORTANT: every lookup passes an explicit `defaultValue`.
 *
 * i18next returns the key itself when a key is absent, which is a truthy
 * string. The previous `map[id] || defaultName` guard therefore never fired,
 * and because no locale defined a `roomTypes` namespace at all, every room
 * name and description rendered in the UI as the literal string
 * "roomTypes.rt_ocean_suite.name". Supplying `defaultValue` means a missing
 * key degrades to the seeded English content instead of leaking a key.
 */

export function getLocalizedPropertyDescription(propertyId: string, defaultDesc: string, t: TFunction, propertyCode?: string): string {
  if (propertyId === 'prop_coastal' || propertyCode === 'BYR') {
    return t('properties.coastal.description', { defaultValue: defaultDesc });
  }
  if (propertyId === 'prop_alpine') {
    return t('properties.alpine.description', { defaultValue: defaultDesc });
  }
  return defaultDesc;
}

export function getLocalizedPropertyTagline(propertyId: string, defaultTagline: string, t: TFunction, propertyCode?: string): string {
  if (propertyId === 'prop_coastal' || propertyCode === 'BYR') {
    return t('properties.coastal.tagline', { defaultValue: defaultTagline });
  }
  if (propertyId === 'prop_alpine') {
    return t('properties.alpine.tagline', { defaultValue: defaultTagline });
  }
  return defaultTagline;
}

const KNOWN_ROOM_TYPE_IDS = new Set([
  'rt_ocean_suite',
  'rt_deluxe_garden',
  'rt_cliffside_villa',
  'rt_timber_chalet',
  'rt_alpine_studio'
]);

const ROOM_CODE_TO_I18N_ID: Record<string, string> = {
  'OVR-STE': 'rt_ocean_suite',
  'GDN-DLX': 'rt_deluxe_garden',
  'PLG-VIL': 'rt_cliffside_villa',
  'WEL-STD': 'rt_wellness_studio',
  'FAM-RES': 'rt_family_residence',
  'ACC-STE': 'rt_accessible_suite'
};

export function getLocalizedRoomName(roomTypeId: string, defaultName: string, t: TFunction, roomCode?: string): string {
  const key = KNOWN_ROOM_TYPE_IDS.has(roomTypeId) ? roomTypeId : ROOM_CODE_TO_I18N_ID[roomCode ?? ''];
  if (!key) return defaultName;
  return t(`roomTypes.${key}.name`, { defaultValue: defaultName });
}

export function getLocalizedRoomDescription(roomTypeId: string, defaultDesc: string, t: TFunction, roomCode?: string): string {
  const key = KNOWN_ROOM_TYPE_IDS.has(roomTypeId) ? roomTypeId : ROOM_CODE_TO_I18N_ID[roomCode ?? ''];
  if (!key) return defaultDesc;
  return t(`roomTypes.${key}.description`, { defaultValue: defaultDesc });
}

export function getLocalizedOptionalServiceName(serviceId: string, defaultName: string, t: TFunction): string {
  return t(`optionalServices.${serviceId}.name`, { defaultValue: defaultName });
}

export function getLocalizedOptionalServiceDescription(serviceId: string, defaultDescription: string, t: TFunction): string {
  return t(`optionalServices.${serviceId}.description`, { defaultValue: defaultDescription });
}

export function getLocalizedAmenity(amenityName: string, t: TFunction): string {
  const map: Record<string, string> = {
    'Infinity Pool': t('amenities.infinityPool'),
    'Thermal Day Spa': t('amenities.thermalDaySpa'),
    'Private Beach Path': t('amenities.privateBeachPath'),
    'Valet Parking': t('amenities.valetParking'),
    'Sub-Zero Bar': t('amenities.subZeroBar'),
    'Helipad': t('amenities.helipad'),
    'Concierge Service': t('amenities.conciergeService'),
    'Free High-Speed Wi-Fi': t('amenities.freeWifi'),
    'Heated Ski Storage & Boot Dryers': t('amenities.heatedSkiStorage'),
    'Cedar Hot Tubs': t('amenities.cedarHotTubs'),
    'Open Stone Fireplaces': t('amenities.openStoneFireplaces'),
    'Underground Heated Parking': t('amenities.undergroundParking'),
    'Whisky & Wine Lounge': t('amenities.whiskyLounge'),
    'Sauna & Cold Plunge': t('amenities.saunaColdPlunge'),
    'Shuttle to Ski Lifts': t('amenities.shuttleSkiLifts'),
    'Ocean View Deck': t('amenities.oceanViewDeck'),
    'Stone Bathtub': t('amenities.stoneBathtub'),
    'Nespresso Virtuo': t('amenities.nespresso'),
    'Bose Soundbar': t('amenities.boseSoundbar'),
    'Pillow Menu': t('amenities.pillowMenu'),
    'Custom Linen Bathrobes': t('amenities.linenBathrobes'),
    'Private Rain Courtyard': t('amenities.rainCourtyard'),
    'Double Rain Shower': t('amenities.rainShower'),
    'Minibar with Local Artisanal Treats': t('amenities.minibar'),
    'Smart TV': t('amenities.smartTv'),
    'Private Heated Plunge Pool': t('amenities.heatedPlungePool'),
    'Dedicated Butler': t('amenities.dedicatedButler'),
    'Sub-Zero Wine Fridge': t('amenities.wineFridge'),
    'Outdoor Fire Pit': t('amenities.firePit'),
    'Full Kitchenette': t('amenities.kitchenette'),
    'Stone Wood Fireplace': t('amenities.woodFireplace'),
    'Heated Ski Boot Rack': t('amenities.heatedBootRack'),
    'Mountain Sunset Balcony': t('amenities.sunsetBalcony'),
    'Dyson Airwrap': t('amenities.dysonAirwrap')
  };
  return map[amenityName] || amenityName;
}

export function getLocalizedCategory(category: string, t: TFunction): string {
  const catLower = category.toLowerCase();
  switch (catLower) {
    case 'all': return t('categories.all');
    case 'suite': return t('categories.suite');
    case 'deluxe': return t('categories.deluxe');
    case 'villa': return t('categories.villa');
    case 'chalet': return t('categories.chalet');
    case 'studio': return t('categories.studio');
    default: return category;
  }
}

export function getLocalizedStatus(status: string, t: TFunction): string {
  switch (status) {
    case 'confirmed': return t('statuses.confirmed');
    case 'checked_in': return t('statuses.checkedIn');
    case 'checked_out': return t('statuses.checkedOut');
    case 'cancelled': return t('statuses.cancelled');
    case 'paid': return t('statuses.paid');
    case 'unpaid': return t('statuses.unpaid');
    case 'deposit_paid': return t('statuses.depositPaid');
    case 'pending': return t('statuses.pending');
    case 'clean': return t('statuses.clean');
    case 'dirty': return t('statuses.dirty');
    case 'inspecting': return t('statuses.inspecting');
    case 'out_of_service': return t('statuses.outOfService');
    case 'in_cleaning': return t('statuses.inCleaning', { defaultValue: 'In cleaning' });
    case 'inspected': return t('statuses.inspected', { defaultValue: 'Inspected' });
    case 'partial': return t('statuses.partial', { defaultValue: 'Partial' });
    case 'refunded': return t('statuses.refunded', { defaultValue: 'Refunded' });
    case 'no_show': return t('statuses.noShow', { defaultValue: 'No show' });
    default: return status.replace(/_/g, ' ');
  }
}
