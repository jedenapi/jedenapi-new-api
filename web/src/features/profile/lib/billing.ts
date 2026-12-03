/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { z } from 'zod'

import type { BillingProfile } from '../types'

// JEDEN: invoice details (Dane do faktury).

export const billingProfileQueryKey = ['profile', 'billing'] as const

/** EU member states, whose tax IDs are checked in VIES or the Biała lista. */
export const EU_COUNTRY_CODES = [
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR',
  'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO',
  'SE', 'SI', 'SK',
] as const

/** ISO 3166-1 alpha-2 codes; the names come from Intl.DisplayNames. */
export const BILLING_COUNTRY_CODES = [
  'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AR', 'AS', 'AT', 'AU',
  'AW', 'AX', 'AZ', 'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ',
  'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BW', 'BY', 'BZ', 'CA',
  'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR',
  'CU', 'CV', 'CW', 'CX', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ',
  'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM', 'FO',
  'FR', 'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN',
  'GP', 'GQ', 'GR', 'GT', 'GU', 'GW', 'GY', 'HK', 'HN', 'HR', 'HT', 'HU',
  'ID', 'IE', 'IL', 'IM', 'IN', 'IQ', 'IR', 'IS', 'IT', 'JE', 'JM', 'JO',
  'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ',
  'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA',
  'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP',
  'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC',
  'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ', 'OM', 'PA',
  'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW',
  'PY', 'QA', 'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE',
  'SG', 'SH', 'SI', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV',
  'SX', 'SY', 'SZ', 'TC', 'TD', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN',
  'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY', 'UZ',
  'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU', 'WF', 'WS', 'XK', 'YE', 'YT',
  'ZA', 'ZM', 'ZW',
] as const

export function isEUCountry(countryCode: string): boolean {
  return (EU_COUNTRY_CODES as readonly string[]).includes(countryCode)
}

/** Country options sorted by their name in the interface language. */
export function billingCountryOptions(
  locale: string | undefined
): { value: string; label: string }[] {
  let names: Intl.DisplayNames | undefined
  try {
    names = new Intl.DisplayNames(locale ? [locale] : undefined, {
      type: 'region',
    })
  } catch {
    names = undefined
  }
  return BILLING_COUNTRY_CODES.map((code) => ({
    value: code,
    label: `${names?.of(code) ?? code} (${code})`,
  })).sort((a, b) => a.label.localeCompare(b.label, locale))
}

// Messages are i18n keys; FormMessage translates them. They match the
// messages the server sends for the same mistakes.
export const billingProfileSchema = z
  .object({
    customer_type: z.enum(['business', 'individual']),
    country_code: z.string().regex(/^[A-Z]{2}$/, 'Choose your country'),
    tax_id: z.string().trim().max(40, 'A field is too long'),
    company_name: z.string().trim().max(255, 'A field is too long'),
    full_name: z.string().trim().max(255, 'A field is too long'),
    street: z.string().trim().max(255, 'A field is too long'),
    postal_code: z.string().trim().max(32, 'A field is too long'),
    city: z.string().trim().max(128, 'A field is too long'),
    invoice_email: z
      .string()
      .trim()
      .max(255, 'A field is too long')
      .refine(
        (value) => value === '' || z.email().safeParse(value).success,
        'Enter a valid email address'
      ),
    wants_invoice: z.boolean(),
    business_declared: z.boolean(),
  })
  .superRefine((values, context) => {
    const addressFields = ['street', 'postal_code', 'city'] as const
    if (values.customer_type === 'business') {
      if (values.tax_id === '') {
        context.addIssue({
          code: 'custom',
          path: ['tax_id'],
          message: 'Enter a valid tax ID',
        })
      }
      for (const field of ['company_name', ...addressFields] as const) {
        if (values[field] === '') {
          context.addIssue({
            code: 'custom',
            path: [field],
            message: 'This field is required',
          })
        }
      }
      if (!values.business_declared) {
        context.addIssue({
          code: 'custom',
          path: ['business_declared'],
          message: 'Confirm that you buy for your business activity',
        })
      }
      return
    }
    if (!values.wants_invoice) return
    for (const field of ['full_name', ...addressFields] as const) {
      if (values[field] === '') {
        context.addIssue({
          code: 'custom',
          path: [field],
          message: 'This field is required',
        })
      }
    }
  })

export type BillingProfileFormValues = z.infer<typeof billingProfileSchema>

export function billingProfileFormValues(
  profile: BillingProfile | null | undefined
): BillingProfileFormValues {
  return {
    customer_type: profile?.customer_type ?? 'business',
    country_code: profile?.country_code ?? 'PL',
    tax_id: profile?.tax_id ?? '',
    company_name: profile?.company_name ?? '',
    full_name: profile?.full_name ?? '',
    street: profile?.street ?? '',
    postal_code: profile?.postal_code ?? '',
    city: profile?.city ?? '',
    invoice_email: profile?.invoice_email ?? '',
    wants_invoice: profile?.wants_invoice ?? false,
    business_declared: profile?.business_declared ?? false,
  }
}
