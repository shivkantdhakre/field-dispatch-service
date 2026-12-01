import { cn } from '@/lib/utils';

interface IllustrationProps {
  className?: string;
}

export function NoJobsIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 180 120"
      fill="none"
      aria-hidden="true"
      className={cn('h-24 w-36', className)}
    >
      <rect
        x="16"
        y="16"
        width="148"
        height="88"
        rx="12"
        fill="#F8FAFC"
        stroke="#DCE2EA"
        strokeWidth="1.5"
      />
      <rect x="30" y="30" width="52" height="10" rx="5" fill="#E2E8F0" />
      <rect x="30" y="48" width="120" height="22" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeDasharray="4 4" />
      <rect x="30" y="76" width="84" height="14" rx="5" fill="#E2E8F0" opacity="0.65" />
      <circle cx="132" cy="78" r="18" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="2" />
      <path d="M126 78H138M132 72V84" stroke="#1D4ED8" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function NoAlertsIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 180 120"
      fill="none"
      aria-hidden="true"
      className={cn('h-24 w-36', className)}
    >
      <rect
        x="20"
        y="18"
        width="140"
        height="84"
        rx="12"
        fill="#F0FDF4"
        stroke="#BBF7D0"
        strokeWidth="1.5"
      />
      <path d="M38 42H96M38 56H82M38 70H70" stroke="#86EFAC" strokeWidth="4" strokeLinecap="round" />
      <circle cx="122" cy="60" r="22" fill="#FFFFFF" stroke="#15803D" strokeWidth="2" />
      <path
        d="M113 60.5L119.5 67L132 53.5"
        stroke="#15803D"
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
      viewBox="0 0 160 96"
      fill="none"
      aria-hidden="true"
      className={cn('h-20 w-32', className)}
    >
      <rect
        x="14"
        y="14"
        width="132"
        height="68"
        rx="10"
        fill="#F8FAFC"
        stroke="#DCE2EA"
        strokeWidth="1.5"
      />
      <path
        d="M44 48L58 34L66 42L52 56L44 48Z"
        fill="#EFF6FF"
        stroke="#1D4ED8"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <rect x="78" y="34" width="48" height="8" rx="4" fill="#CBD5E1" />
      <rect x="78" y="48" width="34" height="8" rx="4" fill="#E2E8F0" />
    </svg>
  );
}

export function UnavailableStateIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 180 120"
      fill="none"
      aria-hidden="true"
      className={cn('h-24 w-36', className)}
    >
      <rect
        x="22"
        y="18"
        width="136"
        height="84"
        rx="12"
        fill="#FEF2F2"
        stroke="#FECACA"
        strokeWidth="1.5"
      />
      <circle cx="90" cy="60" r="24" fill="#FFFFFF" stroke="#B91C1C" strokeWidth="2" />
      <path d="M90 48V62" stroke="#B91C1C" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="90" cy="70" r="1.75" fill="#B91C1C" />
    </svg>
  );
}

export function NoTimelineIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 160 96"
      fill="none"
      aria-hidden="true"
      className={cn('h-20 w-32', className)}
    >
      <rect
        x="14"
        y="14"
        width="132"
        height="68"
        rx="10"
        fill="#F8FAFC"
        stroke="#DCE2EA"
        strokeWidth="1.5"
      />
      <path d="M44 28V68" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
      <circle cx="44" cy="36" r="5" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="1.75" />
      <circle cx="44" cy="60" r="5" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.75" />
      <rect x="60" y="32" width="64" height="8" rx="4" fill="#CBD5E1" />
      <rect x="60" y="56" width="46" height="8" rx="4" fill="#E2E8F0" />
    </svg>
  );
}
