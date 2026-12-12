import { createError, parseError, type ErrorOptions } from 'evlog'
import { checkoutResponse } from './events'

export const checkoutFailures = [
  {
    label: 'Card declined',
    icon: 'i-lucide-credit-card',
    error: { ...checkoutResponse, status: 402, code: 'PAYMENT_DECLINED' },
  },
  {
    label: 'Cart expired',
    icon: 'i-lucide-shopping-cart',
    error: {
      status: 409,
      code: 'CART_EXPIRED',
      message: 'Your cart expired',
      why: 'Reservation timed out',
      fix: 'Review the restored cart',
    },
  },
  {
    label: 'Sold out',
    icon: 'i-lucide-package-x',
    error: {
      status: 409,
      code: 'OUT_OF_STOCK',
      message: 'The tote sold out',
      why: 'Last tote just sold',
      fix: 'Remove it from your cart',
    },
  },
] as const

const fallback = { code: undefined, call: 'toast.add(…)', action: 'Dismiss', reset: 'Show toast' } as const
export const checkoutBranches = [
  { code: 'PAYMENT_DECLINED', call: 'showRetryWithDifferentCard()', action: 'Use card •••• 1881', reset: 'Undo' },
  { code: 'CART_EXPIRED', call: 'rebuildCart()', action: 'Review cart', reset: 'Back' },
  fallback,
] as const

export function checkoutPreview(options: ErrorOptions, reworded: boolean) {
  const thrown = createError(reworded ? { ...options, message: 'Checkout failed' } : options)
  const error = parseError({ data: thrown.toJSON() })
  const branch = checkoutBranches.find(item => item.code === error.code) ?? fallback
  return { error, branch }
}
