import { cloneElement, isValidElement } from 'react'
import { cn } from '@/lib/utils'

const VARIANT = {
  default: 'bg-slate-900 text-white hover:bg-slate-800',
  destructive: 'bg-red-600 text-white hover:bg-red-700',
  outline: 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50',
  secondary: 'bg-slate-100 text-slate-900 hover:bg-slate-200',
  ghost: 'text-slate-700 hover:bg-slate-100',
  link: 'text-orange-600 underline-offset-4 hover:underline',
} as const
const SIZE = { default: 'h-10 px-4 py-2', sm: 'h-9 px-3', lg: 'h-11 px-8', icon: 'h-10 w-10' } as const
const BASE = 'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0'

export type ButtonProps = React.ComponentProps<'button'> & {
  variant?: keyof typeof VARIANT
  size?: keyof typeof SIZE
  /** style the single child (for example a <Link>) as the button instead of rendering a <button> */
  asChild?: boolean
}

export function Button({ className, variant = 'default', size = 'default', type = 'button', asChild, children, ...props }: ButtonProps) {
  const classes = cn(BASE, VARIANT[variant], SIZE[size], className)
  if (asChild && isValidElement<{ className?: string }>(children)) {
    return cloneElement(children, { className: cn(classes, children.props.className) })
  }
  return <button type={type} className={classes} {...props}>{children}</button>
}
