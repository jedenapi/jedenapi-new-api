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
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'

import type { BillingProfile } from '../types'

type BillingVerificationBadgeProps = {
  profile: BillingProfile
}

/** Shows what the public registry said about the saved tax ID. */
export function BillingVerificationBadge(props: BillingVerificationBadgeProps) {
  const { t } = useTranslation()
  if (props.profile.customer_type !== 'business') return null

  switch (props.profile.verification_status) {
    case 'verified': {
      const label =
        props.profile.verification_source === 'vies'
          ? t('Verified in VIES')
          : t('Verified in Biała lista')
      return (
        <Badge variant='secondary'>
          {label}
          {props.profile.verified_vat_status
            ? ` · VAT: ${props.profile.verified_vat_status}`
            : ''}
        </Badge>
      )
    }
    case 'not_found':
      return <Badge variant='warning'>{t('Not found in the registry')}</Badge>
    case 'unavailable':
      return <Badge variant='warning'>{t('Not verified yet')}</Badge>
    default:
      return <Badge variant='outline'>{t('Not checked automatically')}</Badge>
  }
}
