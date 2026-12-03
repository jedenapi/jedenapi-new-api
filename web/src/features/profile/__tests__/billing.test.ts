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
import { describe, expect, it } from 'vitest'

import { toIntlLocale } from '@/i18n/languages'

import {
  billingCountryOptions,
  billingProfileFormValues,
  billingProfileSchema,
} from '../lib/billing'

function issuePaths(values: unknown): string[] {
  const result = billingProfileSchema.safeParse(values)
  if (result.success) return []
  return result.error.issues.map((issue) => issue.path.join('.'))
}

describe('billing profile form', () => {
  it('requires tax ID, company address and the B2B declaration for a business', () => {
    const values = billingProfileFormValues(null)

    expect(issuePaths(values).sort()).toEqual(
      [
        'business_declared',
        'city',
        'company_name',
        'postal_code',
        'street',
        'tax_id',
      ].sort()
    )
  })

  it('accepts a private person who wants no invoice with only a country', () => {
    const values = {
      ...billingProfileFormValues(null),
      customer_type: 'individual',
      country_code: 'DE',
    }

    expect(issuePaths(values)).toEqual([])
  })

  it('requires name and address when a private person wants invoices', () => {
    const values = {
      ...billingProfileFormValues(null),
      customer_type: 'individual',
      wants_invoice: true,
    }

    expect(issuePaths(values).sort()).toEqual(
      ['city', 'full_name', 'postal_code', 'street'].sort()
    )
  })

  it('rejects an invalid invoice email but accepts an empty one', () => {
    const base = {
      ...billingProfileFormValues(null),
      customer_type: 'individual',
    }

    expect(issuePaths({ ...base, invoice_email: 'not-an-email' })).toEqual([
      'invoice_email',
    ])
    expect(issuePaths({ ...base, invoice_email: '' })).toEqual([])
  })

  it('names countries in the interface language, including Chinese codes', () => {
    const polish = billingCountryOptions(toIntlLocale('pl'))
    const chinese = billingCountryOptions(toIntlLocale('zhCN'))

    expect(polish.find((option) => option.value === 'DE')?.label).toBe(
      'Niemcy (DE)'
    )
    expect(chinese.find((option) => option.value === 'DE')?.label).toBe(
      '德国 (DE)'
    )
  })
})
