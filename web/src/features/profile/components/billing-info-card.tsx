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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, ReceiptText, Search } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Combobox } from '@/components/ui/combobox'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { TitledCard } from '@/components/ui/titled-card'
import { toIntlLocale } from '@/i18n/languages'
import { createServerError } from '@/lib/server-error-message'

import { getBillingProfile, lookupTaxId, updateBillingProfile } from '../api'
import {
  billingCountryOptions,
  billingProfileFormValues,
  billingProfileQueryKey,
  billingProfileSchema,
  isEUCountry,
  type BillingProfileFormValues,
} from '../lib/billing'
import type { BillingProfile } from '../types'
import { BillingVerificationBadge } from './billing-verification-badge'

type BillingInfoCardProps = {
  accountEmail?: string
}

export function BillingInfoCard(props: BillingInfoCardProps) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const countryOptions = useMemo(() => billingCountryOptions(locale), [locale])

  const query = useQuery({
    queryKey: billingProfileQueryKey,
    queryFn: async () => {
      const response = await getBillingProfile()
      if (!response.success) {
        throw createServerError(response, t('Failed to load invoice details'))
      }
      return response.data ?? null
    },
  })

  const form = useForm<BillingProfileFormValues>({
    resolver: zodResolver(billingProfileSchema),
    defaultValues: billingProfileFormValues(null),
  })

  useEffect(() => {
    if (query.isSuccess) {
      form.reset(billingProfileFormValues(query.data))
    }
  }, [query.isSuccess, query.data, form])

  const customerType = useWatch({ control: form.control, name: 'customer_type' })
  const countryCode = useWatch({ control: form.control, name: 'country_code' })
  const wantsInvoice = useWatch({ control: form.control, name: 'wants_invoice' })
  const isBusiness = customerType === 'business'
  const showAddress = isBusiness || wantsInvoice

  const save = useMutation({
    mutationFn: async (values: BillingProfileFormValues) => {
      const response = await updateBillingProfile(values)
      if (!response.success || !response.data) {
        throw createServerError(response, t('Failed to save invoice details'))
      }
      return response.data
    },
    onSuccess: (profile: BillingProfile) => {
      queryClient.setQueryData(billingProfileQueryKey, profile)
      toast.success(t('Invoice details saved'))
    },
  })

  const lookup = useMutation({
    mutationFn: async () => {
      const response = await lookupTaxId(
        form.getValues('country_code'),
        form.getValues('tax_id')
      )
      if (!response.success || !response.data) {
        throw createServerError(response, t('The tax ID could not be checked'))
      }
      return response.data
    },
    onSuccess: (result) => {
      if (result.status === 'not_found') {
        toast.warning(
          t(
            'The registry does not list this tax ID. Check the number; you can still save it for manual review.'
          )
        )
        return
      }
      if (result.status === 'unavailable') {
        toast.warning(
          t('The registry is not available right now. Please try again later.')
        )
        return
      }
      const filled = {
        company_name: result.name,
        street: result.street,
        postal_code: result.postal_code,
        city: result.city,
      }
      for (const [field, value] of Object.entries(filled)) {
        if (value) {
          form.setValue(field as keyof typeof filled, value, {
            shouldDirty: true,
            shouldValidate: true,
          })
        }
      }
      toast.success(
        result.name
          ? t('Company details filled in from the registry')
          : t('The tax ID is valid. The registry does not publish the company name and address; please enter them.')
      )
    },
  })

  let taxIdHint = t('Tax IDs from outside the EU are not checked automatically.')
  if (countryCode === 'PL') {
    taxIdHint = t(
      'Checked in the Ministry of Finance Biała lista podatników VAT.'
    )
  } else if (isEUCountry(countryCode)) {
    taxIdHint = t('EU VAT numbers are checked in the European Commission VIES system.')
  }

  return (
    <TitledCard
      title={t('Invoice details')}
      description={t('These details appear on the invoices for your top-ups.')}
      icon={<ReceiptText className='h-4 w-4' />}
      iconTone='chart-2'
      disableHoverEffect
      action={
        query.data ? <BillingVerificationBadge profile={query.data} /> : null
      }
    >
      {query.isPending && <LoadingState />}
      {query.isError && (
        <ErrorState
          description={t('Failed to load invoice details')}
          onRetry={() => void query.refetch()}
        />
      )}
      {query.isSuccess && (
        <Form {...form}>
          <form
            className='space-y-4'
            onSubmit={form.handleSubmit((values) => save.mutate(values))}
          >
            <FormField
              control={form.control}
              name='customer_type'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('I buy as')}</FormLabel>
                  <FormControl>
                    <RadioGroup
                      value={field.value}
                      onValueChange={(value) => field.onChange(value)}
                      className='grid gap-2 sm:grid-cols-2'
                    >
                      <label className='flex items-center gap-2 rounded-md border p-3 text-sm'>
                        <RadioGroupItem value='business' />
                        {t('Business (company or sole trader)')}
                      </label>
                      <label className='flex items-center gap-2 rounded-md border p-3 text-sm'>
                        <RadioGroupItem value='individual' />
                        {t('Private person (consumer)')}
                      </label>
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name='country_code'
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>{t('Country')}</FormLabel>
                  <FormControl>
                    <Combobox
                      options={countryOptions}
                      value={field.value}
                      onValueChange={(value) => field.onChange(value ?? '')}
                      placeholder={t('Choose your country')}
                      className='w-full'
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {isBusiness && (
              <FormField
                control={form.control}
                name='tax_id'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel required>
                      {countryCode === 'PL' ? 'NIP' : t('Tax ID / VAT number')}
                    </FormLabel>
                    <div className='flex gap-2'>
                      <FormControl>
                        <Input
                          autoComplete='off'
                          maxLength={40}
                          placeholder={
                            countryCode === 'PL' ? '1234567890' : undefined
                          }
                          {...field}
                        />
                      </FormControl>
                      {isEUCountry(countryCode) && (
                        <Button
                          type='button'
                          variant='outline'
                          disabled={lookup.isPending || field.value.trim() === ''}
                          onClick={() => lookup.mutate()}
                        >
                          {lookup.isPending ? (
                            <Loader2 className='h-4 w-4 animate-spin' />
                          ) : (
                            <Search className='h-4 w-4' />
                          )}
                          {t('Fetch company details')}
                        </Button>
                      )}
                    </div>
                    <FormDescription>{taxIdHint}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            {!isBusiness && (
              <FormField
                control={form.control}
                name='wants_invoice'
                render={({ field }) => (
                  <FormItem>
                    <label className='flex items-start gap-2 text-sm'>
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(checked) => field.onChange(checked)}
                        />
                      </FormControl>
                      <span>
                        {t('I want invoices with my name and address')}
                      </span>
                    </label>
                    <FormDescription>
                      {t(
                        'We do not need your PESEL or any ID card number for an invoice.'
                      )}
                    </FormDescription>
                  </FormItem>
                )}
              />
            )}

            {showAddress && (
              <div className='grid gap-4 sm:grid-cols-2'>
                <BillingTextField
                  name={isBusiness ? 'company_name' : 'full_name'}
                  label={isBusiness ? t('Company name') : t('Full name')}
                  autoComplete={isBusiness ? 'organization' : 'name'}
                  className='sm:col-span-2'
                  form={form}
                />
                <BillingTextField
                  name='street'
                  label={t('Street and number')}
                  autoComplete='street-address'
                  className='sm:col-span-2'
                  form={form}
                />
                <BillingTextField
                  name='postal_code'
                  label={t('Postal code')}
                  autoComplete='postal-code'
                  form={form}
                />
                <BillingTextField
                  name='city'
                  label={t('City')}
                  autoComplete='address-level2'
                  form={form}
                />
              </div>
            )}

            <FormField
              control={form.control}
              name='invoice_email'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Email for invoices')}</FormLabel>
                  <FormControl>
                    <Input
                      type='email'
                      autoComplete='email'
                      placeholder={props.accountEmail}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    {t('Leave empty to use your account email.')}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {isBusiness && (
              <FormField
                control={form.control}
                name='business_declared'
                render={({ field }) => (
                  <FormItem>
                    <label className='flex items-start gap-2 text-sm'>
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(checked) => field.onChange(checked)}
                        />
                      </FormControl>
                      <span>
                        {t(
                          'I declare that I buy in connection with my business activity (B2B).'
                        )}
                      </span>
                    </label>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <div className='flex justify-end'>
              <Button type='submit' disabled={save.isPending}>
                {save.isPending && <Loader2 className='h-4 w-4 animate-spin' />}
                {save.isPending ? t('Saving...') : t('Save')}
              </Button>
            </div>
          </form>
        </Form>
      )}
    </TitledCard>
  )
}

type BillingTextFieldProps = {
  name: 'company_name' | 'full_name' | 'street' | 'postal_code' | 'city'
  label: string
  autoComplete: string
  className?: string
  form: ReturnType<typeof useForm<BillingProfileFormValues>>
}

function BillingTextField(props: BillingTextFieldProps) {
  return (
    <FormField
      control={props.form.control}
      name={props.name}
      render={({ field }) => (
        <FormItem className={props.className}>
          <FormLabel required>{props.label}</FormLabel>
          <FormControl>
            <Input autoComplete={props.autoComplete} {...field} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}
