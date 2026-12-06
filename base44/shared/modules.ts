export const PLAN_LEVEL: Record<string, number> = {
  free: 0,
  starter: 1,
  pro: 2,
  enterprise: 3,
};

export const MODULE_MINIMUM_PLAN: Record<string, string> = {
  forms: 'free',
  schedule: 'starter',
  leave: 'starter',
  chat: 'starter',
  gps: 'starter',
  payroll: 'pro',
  reports: 'pro',
  audit: 'pro',
  assistant: 'pro',
};

export function isModuleEntitled(plan: string, key: string): boolean {
  const minimum = MODULE_MINIMUM_PLAN[key];
  if (!minimum) return key === 'timekeeping';
  return (PLAN_LEVEL[plan] ?? 0) >= (PLAN_LEVEL[minimum] ?? 0);
}

export const MODULE_KEYS = ['timekeeping', ...Object.keys(MODULE_MINIMUM_PLAN)];

export function isModuleEnabled(organization: any, key: string, fullAccess = false): boolean {
  if (key === 'timekeeping' || fullAccess) return true;
  const override = organization?.settings?.module_overrides?.[key];
  if (override === true || override === false) return override;
  if (!isModuleEntitled(String(organization?.plan || 'free'), key)) return false;
  return organization?.settings?.modules?.[key] !== false;
}

export function sanitizeModuleSettings(plan: string, value: unknown): Record<string, boolean> {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const output: Record<string, boolean> = {};
  for (const key of Object.keys(MODULE_MINIMUM_PLAN)) {
    output[key] = isModuleEntitled(plan, key) && input[key] !== false;
  }
  return output;
}
