"use client"

import { PageHeader } from '@/components/kit'
import { ProductForm } from '@/components/product-form'

export default function NewProductPage() {
  return (
    <>
      <PageHeader back={{ href: '/products', label: 'Products' }} title="Add product" text="Sold by the official Honic store. It appears in the shop as soon as you create it (unless you hide it)." />
      <ProductForm />
    </>
  )
}
