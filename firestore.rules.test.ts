// Reference Security Rules Verification Suite (Dirty Dozen Adversarial Matrix)
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated create', path: 'newsletter_subscriptions/sub1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email create', path: 'newsletter_subscriptions/sub2', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'UID spoofing', path: 'newsletter_subscriptions/sub3', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field injection', path: 'newsletter_subscriptions/sub4', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Forged createdAt timestamp', path: 'newsletter_subscriptions/sub5', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Invalid/oversized email', path: 'newsletter_subscriptions/sub6', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Path variable injection', path: 'newsletter_subscriptions/bad..id', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Cross-user PII get', path: 'newsletter_subscriptions/otherSub', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Blanket list query without uid filter', path: 'newsletter_subscriptions', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Immutable uid/createdAt mutation', path: 'newsletter_subscriptions/sub10', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Type poisoning on update', path: 'newsletter_subscriptions/sub11', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Admin collection privilege escalation', path: 'admins/attacker', expected: 'PERMISSION_DENIED' },
] as const;
