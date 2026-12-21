/**
 * Hotel Management System - single configuration source.
 *
 * Brand and version live here only. Change
 * these constants to rebrand or bump a release; never hardcode either value in
 * a component.
 *
 * NOTE: no credential, key or account identifier belongs in this file. Secrets
 * are read from the environment through `import.meta.env` at the point of use.
 */

/** Global display name for the operating brand. */
export const BRAND = 'Sample System';

/** Guest-facing hotel brand. */
export const HOTEL_BRAND = 'SAMPLE HOTEL & RESORTS';

/**
 * Application version, format v{major}.{minor}-{patch}.
 *
 * v1.0-1  Initial Google AI Studio export.
 * v1.1-1  Compliance audit: authentication hardening, booking-engine
 *         correctness, routing completion, Supabase integration groundwork.
 */
export const APP_VERSION = 'v1.1-1';

/** Currency for all guest-facing pricing. */
export const CURRENCY = 'AUD' as const;

/** Australian GST is 1/11th of a tax-inclusive amount. */
export const GST_DIVISOR = 11;
