export interface DefaultCategory {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  /** Left out means active. Applied only when the seed first creates the category. */
  readonly isActive?: boolean;
}

/** The default categories from the requirements (Module 3). Seeded once; never overwritten. */
export const DEFAULT_ASSET_CATEGORIES: readonly DefaultCategory[] = [
  { code: 'LAPTOP', name: 'Laptop', description: 'Portable computers' },
  { code: 'DESKTOP', name: 'Desktop', description: 'Desktop computers and workstations' },
  { code: 'MONITOR', name: 'Monitor', description: 'Displays and screens' },
  { code: 'PRINTER', name: 'Printer', description: 'Printers, scanners and copiers' },
  { code: 'SERVER', name: 'Server', description: 'Physical servers' },
  { code: 'NETWORK_SWITCH', name: 'Network Switch', description: 'Network switches' },
  { code: 'ROUTER', name: 'Router', description: 'Routers and gateways' },
  { code: 'FIREWALL', name: 'Firewall', description: 'Firewall appliances' },
  { code: 'STORAGE_DEVICE', name: 'Storage Device', description: 'NAS, SAN and external drives' },
  { code: 'MOBILE_PHONE', name: 'Mobile Phone', description: 'Company mobile phones' },
  { code: 'TABLET', name: 'Tablet', description: 'Tablets' },
  { code: 'UPS', name: 'UPS', description: 'Uninterruptible power supplies' },
  { code: 'ACCESSORIES', name: 'Accessories', description: 'Keyboards, mice, docks and cables' },
  {
    code: 'SOFTWARE_LICENSE',
    name: 'Software License',
    description: 'Software licences',
    // LIC-1: licences have their own register, with seats and expiry dates.
    isActive: false,
  },
  { code: 'OTHER', name: 'Other', description: 'Anything not covered above' },
];
