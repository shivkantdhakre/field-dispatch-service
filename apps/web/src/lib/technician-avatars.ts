export interface TechnicianProfileVisual {
  avatarUrl: string;
  specialty: string;
}

const KNOWN_TECHNICIAN_PROFILES: Record<string, TechnicianProfileVisual> = {
  'arjun nair': {
    avatarUrl: '/images/team/arjun-nair.webp',
    specialty: 'HVAC & Refrigeration',
  },
  'priya sharma': {
    avatarUrl: '/images/team/priya-sharma.webp',
    specialty: 'Electrical & Controls',
  },
  'rohan das': {
    avatarUrl: '/images/team/rohan-das.webp',
    specialty: 'Plumbing & Piping',
  },
  'ananya iyer': {
    avatarUrl: '/images/team/ananya-iyer.webp',
    specialty: 'Facility Care & Audits',
  },
  'vikram patel': {
    avatarUrl: '/images/team/vikram-patel.webp',
    specialty: 'Preventive Diagnostics',
  },
};

export function getTechnicianProfileVisual(
  name: string,
): TechnicianProfileVisual | null {
  const key = name.trim().toLowerCase();
  return KNOWN_TECHNICIAN_PROFILES[key] ?? null;
}
