import { cn } from '@/lib/utils';

interface IllustrationProps {
  className?: string;
}

/**
 * Geometric operational state illustrations calibrated to the Field Service Dispatch
 * cohesive palette (royal cobalt #1D4ED8, sky blue #BAE6FD/#38BDF8, butter yellow #FEF08A/#FACC15,
 * warm cream #FFFDF5, and midnight navy #0B1D3A).
 */
export function NoJobsIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 200 124"
      fill="none"
      aria-hidden="true"
      className={cn('h-24 w-40', className)}
    >
      <rect
        x="16"
        y="14"
        width="168"
        height="96"
        rx="14"
        fill="#FFFFFF"
        stroke="#DCE6F5"
        strokeWidth="1.5"
      />
      <rect x="16" y="14" width="168" height="22" rx="14" fill="#F7FAFF" />
      <path d="M16 36H184" stroke="#DCE6F5" strokeWidth="1.25" />
      <circle cx="30" cy="25" r="2.5" fill="#93C5FD" />
      <circle cx="40" cy="25" r="2.5" fill="#FACC15" />
      <rect x="54" y="21" width="56" height="8" rx="4" fill="#E0F2FE" />

      <rect
        x="30"
        y="48"
        width="140"
        height="22"
        rx="7"
        fill="#FFFDF5"
        stroke="#FDE047"
        strokeDasharray="4 3"
        strokeWidth="1.25"
      />
      <path d="M42 59H98" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" />

      <rect x="30" y="78" width="90" height="18" rx="6" fill="#EFF6FF" />
      <circle cx="152" cy="82" r="18" fill="#1D4ED8" stroke="#BAE6FD" strokeWidth="2" />
      <path
        d="M145 82H159M152 75V89"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EmptyFilterIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 200 124"
      fill="none"
      aria-hidden="true"
      className={cn('h-24 w-40', className)}
    >
      <rect
        x="16"
        y="14"
        width="168"
        height="96"
        rx="14"
        fill="#FFFFFF"
        stroke="#DCE6F5"
        strokeWidth="1.5"
      />
      <path d="M36 40H112M36 58H98M36 76H82" stroke="#DCE6F5" strokeWidth="3" strokeLinecap="round" />
      <circle cx="136" cy="64" r="22" fill="#E0F2FE" stroke="#1D4ED8" strokeWidth="1.75" />
      <circle cx="136" cy="64" r="10" fill="#FEF9C3" stroke="#FACC15" strokeWidth="1.5" />
      <path d="M151 79L165 93" stroke="#0B1D3A" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function NoAlertsIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 200 124"
      fill="none"
      aria-hidden="true"
      className={cn('h-24 w-40', className)}
    >
      <rect
        x="18"
        y="16"
        width="164"
        height="92"
        rx="14"
        fill="#FFFDF5"
        stroke="#BAE6FD"
        strokeWidth="1.5"
      />
      <path
        d="M36 72H62L72 54L82 82L92 64L104 72H118"
        stroke="#1D4ED8"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M36 42H96" stroke="#93C5FD" strokeWidth="3" strokeLinecap="round" />
      <circle cx="144" cy="62" r="22" fill="#E0F2FE" stroke="#1D4ED8" strokeWidth="2" />
      <circle cx="144" cy="62" r="15" fill="#FEF08A" />
      <path
        d="M137 62.5L142 67.5L152 57"
        stroke="#0B1D3A"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function NoPartsIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 180 104"
      fill="none"
      aria-hidden="true"
      className={cn('h-20 w-36', className)}
    >
      <rect
        x="14"
        y="12"
        width="152"
        height="80"
        rx="12"
        fill="#FFFFFF"
        stroke="#DCE6F5"
        strokeWidth="1.5"
      />
      <circle cx="52" cy="52" r="18" fill="#E0F2FE" stroke="#1D4ED8" strokeWidth="1.75" />
      <path
        d="M44 52H60M52 44V60"
        stroke="#1D4ED8"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="82" y="36" width="62" height="9" rx="4.5" fill="#BFDBFE" />
      <rect x="82" y="53" width="44" height="8" rx="4" fill="#FEF08A" />
      <rect x="82" y="67" width="30" height="6" rx="3" fill="#E9EFF9" />
    </svg>
  );
}

export function UnavailableStateIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 200 124"
      fill="none"
      aria-hidden="true"
      className={cn('h-24 w-40', className)}
    >
      <rect
        x="18"
        y="16"
        width="164"
        height="92"
        rx="14"
        fill="#FEF2F2"
        stroke="#FECACA"
        strokeWidth="1.5"
      />
      <path
        d="M36 62H68M132 62H164"
        stroke="#FCA5A5"
        strokeWidth="2"
        strokeDasharray="4 3"
        strokeLinecap="round"
      />
      <circle cx="100" cy="62" r="24" fill="#FFFFFF" stroke="#B91C1C" strokeWidth="2" />
      <path d="M100 50V64" stroke="#B91C1C" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="100" cy="72" r="2" fill="#B91C1C" />
    </svg>
  );
}

export function NoTimelineIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 180 104"
      fill="none"
      aria-hidden="true"
      className={cn('h-20 w-36', className)}
    >
      <rect
        x="14"
        y="12"
        width="152"
        height="80"
        rx="12"
        fill="#FFFFFF"
        stroke="#DCE6F5"
        strokeWidth="1.5"
      />
      <path d="M46 26V78" stroke="#BAE6FD" strokeWidth="2" strokeLinecap="round" />
      <circle cx="46" cy="36" r="5" fill="#FEF08A" stroke="#1D4ED8" strokeWidth="1.75" />
      <circle cx="46" cy="68" r="5" fill="#FFFFFF" stroke="#93C5FD" strokeWidth="1.75" />
      <rect x="64" y="31" width="76" height="9" rx="4.5" fill="#BFDBFE" />
      <rect x="64" y="63" width="56" height="9" rx="4.5" fill="#E9EFF9" />
    </svg>
  );
}

export function SuccessStateIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 180 104"
      fill="none"
      aria-hidden="true"
      className={cn('h-20 w-36', className)}
    >
      <rect
        x="14"
        y="12"
        width="152"
        height="80"
        rx="12"
        fill="#F0FDF4"
        stroke="#BBF7D0"
        strokeWidth="1.5"
      />
      <circle cx="90" cy="52" r="22" fill="#1D4ED8" stroke="#FEF08A" strokeWidth="3" />
      <path
        d="M80 52.5L86.5 59L100 45.5"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
