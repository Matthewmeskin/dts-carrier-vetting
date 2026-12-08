import { cn } from '@/lib/utils'

export type BadgeTone =
  | 'green'
  | 'red'
  | 'amber'
  | 'gray'
  | 'blue'
  | 'maroon'

// Same tones as the Payables portal (dts-sage components/ui.tsx, 12/8): one meaning each.
// Red stops for a person, amber waits, green is fine, blue is on its way, grey is only a
// label. A coloured pill is a soft fill with no outline, so the few that need someone stand
// out from a column of Approved; a grey label keeps a hairline, since it describes the line
// rather than its state.
const TONES: Record<BadgeTone, string> = {
  green: 'bg-emerald-50 text-emerald-900',
  red: 'bg-maroon-50 text-maroon-800',
  amber: 'bg-amber-100 text-amber-900',
  gray: 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200',
  blue: 'bg-brandblue-100 text-brandblue-800',
  maroon: 'bg-maroon-50 text-maroon-800',
}

export function Badge({
  children,
  tone = 'gray',
  className,
}: {
  children: React.ReactNode
  tone?: BadgeTone
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4',
        TONES[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

/** Map a carrier_status string to a tone + label. */
export function carrierStatusTone(status?: string | null): BadgeTone {
  switch (status) {
    case 'Approved':
      return 'green'
    case 'Approved with Restrictions':
    case 'Exception Approved':
      return 'blue'
    case 'Pending Review':
      return 'amber'
    case 'On Hold':
      // Neutral/inactive — deliberately NOT red. A held carrier isn't declined,
      // it's parked and may be reactivated.
      return 'gray'
    case 'Declined':
    case 'Suspended':
    case 'Do Not Use':
      return 'red'
    default:
      return 'gray'
  }
}

/** Tone for an insurance coverage status. */
export function coverageStatusTone(status?: string | null): BadgeTone {
  if (!status) return 'gray'
  if (status === 'Valid') return 'green'
  if (status === 'No-Current-Info') return 'amber'
  return 'gray'
}
