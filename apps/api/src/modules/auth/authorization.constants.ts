export const CAPABILITY_CATALOG = [
  {
    key: 'users.view',
    name: 'View users',
    description: 'View the platform user directory.',
    group: 'Users',
    href: '/admin/users',
    navigationLabel: 'Users',
  },
  {
    key: 'users.manage_sessions',
    name: 'Manage sign-in sessions',
    description: 'Change the multi-device sign-in setting for Users.',
    group: 'Users',
    href: '/admin/users',
    navigationLabel: 'Users',
  },
  {
    key: 'program_changes.view',
    name: 'View Program change requests',
    description: 'View pending Reviewee Program change requests.',
    group: 'Programs',
    href: '/admin/users',
    navigationLabel: 'Program requests',
  },
  {
    key: 'program_changes.decide',
    name: 'Decide Program change requests',
    description: 'Approve or reject Reviewee Program change requests.',
    group: 'Programs',
    href: '/admin/users',
    navigationLabel: 'Program requests',
  },
  {
    key: 'courses.manage_programs',
    name: 'Manage Programs',
    description: 'Create and manage licensure Programs.',
    group: 'Programs and content',
    href: '/admin/content',
    navigationLabel: 'Review Materials',
  },
  {
    key: 'courses.manage_topics',
    name: 'Manage Topics',
    description: 'Create, edit, and delete Program Topics.',
    group: 'Programs and content',
    href: '/admin/content',
    navigationLabel: 'Review Materials',
  },
  {
    key: 'content.view',
    name: 'View review materials',
    description: 'View content authoring data.',
    group: 'Programs and content',
    href: '/admin/content',
    navigationLabel: 'Review Materials',
  },
  {
    key: 'content.manage',
    name: 'Manage review materials',
    description: 'Create, edit, and delete lessons, questions, and flashcards.',
    group: 'Programs and content',
    href: '/admin/content',
    navigationLabel: 'Review Materials',
  },
  {
    key: 'leaderboards.view',
    name: 'View leaderboard settings',
    description: 'View leaderboard seasons and exam classifications.',
    group: 'Leaderboards',
    href: '/admin/leaderboards',
    navigationLabel: 'Leaderboards',
  },
  {
    key: 'leaderboards.manage_schedule',
    name: 'Manage leaderboard schedules',
    description: 'Start and correct leaderboard seasons.',
    group: 'Leaderboards',
    href: '/admin/leaderboards',
    navigationLabel: 'Leaderboards',
  },
  {
    key: 'exams.manage_classifications',
    name: 'Manage exam classifications',
    description: 'Change an exam’s ranking classification.',
    group: 'Leaderboards',
    href: '/admin/leaderboards',
    navigationLabel: 'Leaderboards',
  },
  {
    key: 'exams.manage_mock_boards',
    name: 'Create Mock Board Exams',
    description: 'Create and publish Mock Board Exams from program questions.',
    group: 'Leaderboards',
    href: '/admin/leaderboards',
    navigationLabel: 'Leaderboards',
  },
  {
    key: 'payments.view_proofs',
    name: 'View Payment Proofs',
    description: 'View submitted Payment Proofs.',
    group: 'Payments and support',
    href: '/admin/payments',
    navigationLabel: 'Payment Proofs',
  },
  {
    key: 'payments.review_proofs',
    name: 'Review Payment Proofs',
    description: 'Approve or reject submitted Payment Proofs.',
    group: 'Payments and support',
    href: '/admin/payments',
    navigationLabel: 'Payment Proofs',
  },
  {
    key: 'payments.manage_plans',
    name: 'Manage Subscription Plans',
    description: 'Create subscription plans and manage their payment instructions.',
    group: 'Payments and support',
    href: '/admin/payments',
    navigationLabel: 'Subscription Plans',
  },
  {
    key: 'support.view_threads',
    name: 'View Support Chats',
    description: 'View Reviewee Support Chat threads.',
    group: 'Payments and support',
    href: '/admin/messages',
    navigationLabel: 'Messages',
  },
  {
    key: 'support.reply',
    name: 'Reply in Support Chats',
    description: 'Send replies in Reviewee Support Chat threads.',
    group: 'Payments and support',
    href: '/admin/messages',
    navigationLabel: 'Messages',
  },
] as const;

export type CapabilityKey = (typeof CAPABILITY_CATALOG)[number]['key'];

const CAPABILITY_KEYS = new Set<string>(
  CAPABILITY_CATALOG.map((capability) => capability.key),
);

export function isCapabilityKey(value: string): value is CapabilityKey {
  return CAPABILITY_KEYS.has(value);
}

export function getCapabilityLabel(key: string): string {
  return (
    CAPABILITY_CATALOG.find((capability) => capability.key === key)?.name ?? key
  );
}

export function getRoleNavigation(
  capabilities: string[],
): { href: string; label: string }[] {
  const granted = new Set(capabilities);
  const seen = new Set<string>();
  const navigation: { href: string; label: string }[] = [];

  for (const capability of CAPABILITY_CATALOG) {
    if (!granted.has(capability.key) || seen.has(capability.href)) continue;
    seen.add(capability.href);
    navigation.push({
      href: capability.href,
      label: capability.navigationLabel,
    });
  }

  return navigation;
}

export function getDefaultNavigationOrder(capabilities: string[]): string[] {
  return getRoleNavigation(capabilities).map((item) => item.href);
}
