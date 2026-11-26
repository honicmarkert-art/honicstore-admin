import { cn } from '@/lib/utils'

type Div = React.ComponentProps<'div'>

export const Card = ({ className, ...p }: Div) => <div className={cn('rounded-2xl border border-slate-200/80 bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)]', className)} {...p} />
export const CardHeader = ({ className, ...p }: Div) => <div className={cn('flex flex-col space-y-1.5 p-6', className)} {...p} />
export const CardTitle = ({ className, ...p }: Div) => <div className={cn('text-2xl font-semibold leading-none tracking-tight', className)} {...p} />
export const CardDescription = ({ className, ...p }: Div) => <div className={cn('text-sm text-slate-500', className)} {...p} />
export const CardContent = ({ className, ...p }: Div) => <div className={cn('p-6 pt-0', className)} {...p} />
export const CardFooter = ({ className, ...p }: Div) => <div className={cn('flex items-center p-6 pt-0', className)} {...p} />
