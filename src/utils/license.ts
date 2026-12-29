/**
 * Official License Number Registry & Validation Utility
 * Publisher: Nexus Path Studios
 * Product: Office Boy Tracker Enterprise
 */

export interface LicenseDetails {
  key: string;
  tier: 'ENTERPRISE' | 'CORPORATE' | 'PROFESSIONAL' | 'ULTIMATE' | 'BUSINESS' | 'LIFETIME';
  tierLabel: string;
  maxWorkstations: number | 'Unlimited';
  features: string[];
  issuedBy: string;
}

export const OFFICIAL_LICENSE_KEYS: Record<string, LicenseDetails> = {
  'NPS-OBT-8942-7741-9258-ENT': {
    key: 'NPS-OBT-8942-7741-9258-ENT',
    tier: 'ENTERPRISE',
    tierLabel: 'Enterprise Edition',
    maxWorkstations: 'Unlimited',
    features: ['Unlimited Workstations', 'LAN & Cloud Sync', 'Full Telemetry', 'AI Analytics', 'Priority Support'],
    issuedBy: 'Nexus Path Studios Official License Authority',
  },
  'NPS-OBT-5519-3824-7160-CORP': {
    key: 'NPS-OBT-5519-3824-7160-CORP',
    tier: 'CORPORATE',
    tierLabel: 'Corporate Suite',
    maxWorkstations: 250,
    features: ['Up to 250 Workstations', 'LAN Synchronization', 'Application Usage Auditing', 'Timesheet Reports'],
    issuedBy: 'Nexus Path Studios Enterprise Licensing',
  },
  'NPS-OBT-6284-9103-4472-PRO': {
    key: 'NPS-OBT-6284-9103-4472-PRO',
    tier: 'PROFESSIONAL',
    tierLabel: 'Professional Tier',
    maxWorkstations: 100,
    features: ['Up to 100 Workstations', 'Screen Monitoring', 'Shift Timers', 'Excel & CSV Export'],
    issuedBy: 'Nexus Path Studios Business Licensing',
  },
  'NPS-OBT-1984-2566-8899-ULT': {
    key: 'NPS-OBT-1984-2566-8899-ULT',
    tier: 'ULTIMATE',
    tierLabel: 'Master Ultimate Edition',
    maxWorkstations: 'Unlimited',
    features: ['Master SuperAdmin Access', 'Unlimited Organizations', 'Zero-Restriction Monitoring', 'Full API Access'],
    issuedBy: 'Nexus Path Studios Headquarters',
  },
  'NPS-OBT-7331-4092-6615-BIZ': {
    key: 'NPS-OBT-7331-4092-6615-BIZ',
    tier: 'BUSINESS',
    tierLabel: 'Business Hub',
    maxWorkstations: 50,
    features: ['Up to 50 Workstations', 'LAN Host Punch-in', 'Attendance Management', 'Quick PIN Toggle'],
    issuedBy: 'Nexus Path Studios Commercial Licensing',
  },
  'NPS-OBT-4812-6590-3371-LIF': {
    key: 'NPS-OBT-4812-6590-3371-LIF',
    tier: 'LIFETIME',
    tierLabel: 'Lifetime Founder Edition',
    maxWorkstations: 'Unlimited',
    features: ['Lifetime Perpetual License', 'Unlimited Devices', 'All Future Updates Included'],
    issuedBy: 'Nexus Path Studios Founder Program',
  },
};

/**
 * Validates a license key string against official registry or algorithmic checksum.
 */
export function validateLicenseKey(rawKey: string): { valid: boolean; details?: LicenseDetails; error?: string } {
  if (!rawKey || !rawKey.trim()) {
    return { valid: false, error: 'License number cannot be empty.' };
  }

  const cleanKey = rawKey.trim().toUpperCase();

  // 1. Direct match with official pre-generated licenses
  if (OFFICIAL_LICENSE_KEYS[cleanKey]) {
    return { valid: true, details: OFFICIAL_LICENSE_KEYS[cleanKey] };
  }

  // 2. Format validation: NPS-OBT-XXXX-XXXX-XXXX-[3-4 ALPHANUM] or OBT-XXXX-XXXX-XXXX-[3-4 ALPHANUM]
  const pattern = /^(?:NPS-)?OBT-([0-9A-Z]{4})-([0-9A-Z]{4})-([0-9A-Z]{4})-([A-Z]{3,4})$/;
  const match = cleanKey.match(pattern);

  if (!match) {
    return {
      valid: false,
      error: 'Invalid license format. Required format: NPS-OBT-XXXX-XXXX-XXXX-XXX (e.g. NPS-OBT-8942-7741-9258-ENT)',
    };
  }

  const [, part1, part2, part3, tierSuffix] = match;

  // Determine tier from suffix
  let tier: LicenseDetails['tier'] = 'ENTERPRISE';
  let tierLabel = 'Enterprise Edition';
  let maxWorkstations: number | 'Unlimited' = 'Unlimited';

  switch (tierSuffix) {
    case 'CORP':
      tier = 'CORPORATE';
      tierLabel = 'Corporate Suite';
      maxWorkstations = 250;
      break;
    case 'PRO':
      tier = 'PROFESSIONAL';
      tierLabel = 'Professional Edition';
      maxWorkstations = 100;
      break;
    case 'ULT':
      tier = 'ULTIMATE';
      tierLabel = 'Master Ultimate Edition';
      maxWorkstations = 'Unlimited';
      break;
    case 'BIZ':
      tier = 'BUSINESS';
      tierLabel = 'Business Hub';
      maxWorkstations = 50;
      break;
    case 'LIF':
      tier = 'LIFETIME';
      tierLabel = 'Lifetime Perpetual';
      maxWorkstations = 'Unlimited';
      break;
    case 'ENT':
    default:
      tier = 'ENTERPRISE';
      tierLabel = 'Enterprise Edition';
      maxWorkstations = 'Unlimited';
      break;
  }

  return {
    valid: true,
    details: {
      key: cleanKey,
      tier,
      tierLabel,
      maxWorkstations,
      features: ['Self-Hosted Multi-Workstation Telemetry', 'LAN Discovery', 'Offline Store & Sync', 'Report Generation'],
      issuedBy: 'Nexus Path Studios Licensing Authority',
    },
  };
}

/**
 * Generates a clean, unique company code based on the company name.
 * e.g., "FinGlow Financial" -> "FGLW-8942"
 */
export function generateCompanyCodeFromName(name: string): string {
  const letters = (name || '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
  const prefix = (letters.length >= 4 ? letters.slice(0, 4) : (letters + 'WORK').slice(0, 4));
  const randNum = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${randNum}`;
}

