export const PLANS = [
  {
    id: 'FREE',
    name: 'FREE',
    title: 'FREE Starter',
    badge: 'Default',
    price: 0,
    subtotal: 0,
    taxAmount: 0,
    memberLimit: 10,
    taskLimit: 25,
    vaultLimit: 5,
    tagline: 'Ideal for small teams getting started',
    features: [
      'Up to 10 Team Members',
      'Up to 25 Workspace Tasks',
      'Up to 5 Private Vault Notes',
      'Multi-tenant isolated workspace & audit log',
    ],
  },
  {
    id: 'PRO',
    name: 'PRO',
    title: 'PRO Growth',
    badge: 'Popular',
    price: 999,
    subtotal: 846.61,
    taxAmount: 152.39,
    memberLimit: 30,
    taskLimit: 150,
    vaultLimit: 50,
    tagline: 'For growing teams needing CSV export & 30 seats',
    features: [
      'Up to 30 Team Members',
      'Up to 150 Workspace Tasks',
      'Up to 50 Private Vault Notes',
      'CSV Task Export & 18% GST tax invoices',
    ],
  },
  {
    id: 'BUSINESS',
    name: 'BUSINESS',
    title: 'BUSINESS Scale',
    badge: 'Scale',
    price: 2500,
    subtotal: 2118.64,
    taxAmount: 381.36,
    memberLimit: 60,
    taskLimit: 400,
    vaultLimit: 150,
    tagline: 'Built for multi-department SaaS operations',
    features: [
      'Up to 60 Team Members',
      'Up to 400 Workspace Tasks',
      'Up to 150 Private Vault Notes',
      'CSV Task Export & priority billing receipts',
    ],
  },
  {
    id: 'ENTERPRISE',
    name: 'ENTERPRISE',
    title: 'ENTERPRISE Max',
    badge: '120 Seats',
    price: 5000,
    subtotal: 4237.29,
    taxAmount: 762.71,
    memberLimit: 120,
    taskLimit: 1000,
    vaultLimit: 500,
    tagline: 'High capacity for mid-to-large organizations',
    features: [
      'Up to 120 Team Members',
      'Up to 1,000 Workspace Tasks',
      'Up to 500 Private Vault Notes',
      'Full CSV Export, audit trail & GST invoices',
    ],
  },
  {
    id: 'UNLIMITED',
    name: 'UNLIMITED',
    title: 'Corporate Unlimited',
    badge: 'Unlimited',
    price: 12000,
    subtotal: 10169.49,
    taxAmount: 1830.51,
    memberLimit: -1,
    taskLimit: -1,
    vaultLimit: -1,
    tagline: 'Built for large corporations like Infosys — no seat caps',
    features: [
      'Unlimited Team Members',
      'Unlimited Workspace Tasks',
      'Unlimited Private Vault Notes',
      'Full CSV Export, audit trail & GST invoices',
    ],
  },
];

export const PLAN_ORDER = {
  FREE: 0,
  PRO: 1,
  BUSINESS: 2,
  ENTERPRISE: 3,
  UNLIMITED: 4,
};

export function getPlanConfig(planId) {
  return PLANS.find((p) => p.id === planId) || PLANS[0];
}

export function formatLimit(limit) {
  return limit < 0 ? 'Unlimited' : String(limit);
}
