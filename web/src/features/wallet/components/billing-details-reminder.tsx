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
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ReceiptText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { getBillingProfile } from '@/features/profile/api'
import { billingProfileQueryKey } from '@/features/profile/lib/billing'
import { createServerError } from '@/lib/server-error-message'

/**
 * JEDEN: asks customers who have not saved invoice details to add them before
 * they top up, so each payment can get a correct invoice.
 */
export function BillingDetailsReminder() {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: billingProfileQueryKey,
    queryFn: async () => {
      const response = await getBillingProfile()
      if (!response.success) throw createServerError(response)
      return response.data ?? null
    },
    meta: { errorToast: false },
  })
  if (query.data !== null) return null

  return (
    <Alert>
      <ReceiptText className='h-4 w-4' />
      <AlertTitle>{t('Add your invoice details')}</AlertTitle>
      <AlertDescription>
        <p>
          {t(
            'Before you top up, add your invoice details so we can issue a correct invoice for your payment.'
          )}
        </p>
        <Button
          size='sm'
          variant='outline'
          className='mt-2'
          render={<Link to='/profile' />}
        >
          {t('Add invoice details')}
        </Button>
      </AlertDescription>
    </Alert>
  )
}
