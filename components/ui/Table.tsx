import { cn } from '@/lib/utils'

export function Table({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className="scrollbar-thin w-full overflow-x-auto">
      <table className={cn('dts-table w-full border-collapse text-sm', className)}>
        {children}
      </table>
    </div>
  )
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-slate-50 text-left font-heading text-2xs font-semibold uppercase tracking-wider text-ink-muted">
      {children}
    </thead>
  )
}

export function TH({
  children,
  className,
}: {
  children?: React.ReactNode
  className?: string
}) {
  return (
    <th
      className={cn(
        'whitespace-nowrap border-b-2 border-line px-3 py-2 font-semibold',
        className
      )}
    >
      {children}
    </th>
  )
}

export function TBody({ children }: { children: React.ReactNode }) {
  // The rule between rows comes from .dts-table in globals.css, a shade softer than a card's edge.
  return <tbody>{children}</tbody>
}

export function TR({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode
  className?: string
  onClick?: () => void
}) {
  return (
    <tr
      className={cn('transition', className)}
      onClick={onClick}
    >
      {children}
    </tr>
  )
}

export function TD({
  children,
  className,
}: {
  children?: React.ReactNode
  className?: string
}) {
  return (
    <td className={cn('px-3 py-2 align-middle text-gray-700', className)}>
      {children}
    </td>
  )
}
