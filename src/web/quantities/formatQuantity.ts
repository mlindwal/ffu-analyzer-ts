import type { QuantityUnit } from '#domain/QuantityItems'

const UNIT_LABEL: Record<QuantityUnit, string> = {
  m: 'm',
  m2: 'm²',
  m3: 'm³',
  st: 'pcs',
  ton: 't',
  kg: 'kg',
  tim: 'h',
  km: 'km',
  ha: 'ha',
}

const NUMBER = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 2 })

export const formatNumber = (quantity: number) => NUMBER.format(quantity)

export const unitLabel = (unit: QuantityUnit) => UNIT_LABEL[unit]

export const formatQuantity = (quantity: number, unit: QuantityUnit) => `${formatNumber(quantity)} ${unitLabel(unit)}`
