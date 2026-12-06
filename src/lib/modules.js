export const MODULES = [
  { key: 'timekeeping', name: 'Timekeeping', description: 'Clock in, clock out and timesheets', minimumPlan: 'free', core: true },
  { key: 'forms', name: 'Forms', description: 'Assigned forms, submissions and training records', minimumPlan: 'free' },
  { key: 'schedule', name: 'Workforce Calendar', description: 'Scheduling, assigned jobs and calendar views', minimumPlan: 'starter' },
  { key: 'leave', name: 'Leave', description: 'Leave requests and approvals', minimumPlan: 'starter' },
  { key: 'chat', name: 'Team Chat', description: 'Company and employee conversations', minimumPlan: 'starter' },
  { key: 'gps', name: 'GPS & Location', description: 'GPS-enforced clock-in and location history', minimumPlan: 'starter' },
  { key: 'payroll', name: 'Payroll', description: 'Time approvals, pay rates and payroll runs', minimumPlan: 'pro' },
  { key: 'reports', name: 'Daily Reports', description: 'Job reports and operational reporting', minimumPlan: 'pro' },
  { key: 'audit', name: 'Audit Log', description: 'Company-wide activity history', minimumPlan: 'pro' },
  { key: 'assistant', name: 'AI Assistant', description: 'Role-scoped workforce assistant', minimumPlan: 'pro' },
];

export const PLAN_LEVEL = { free: 0, starter: 1, pro: 2, enterprise: 3 };

export function isModuleEntitled(plan, key) {
  const module = MODULES.find(item => item.key === key);
  if (!module) return true;
  return (PLAN_LEVEL[plan] ?? 0) >= (PLAN_LEVEL[module.minimumPlan] ?? 0);
}

export function isModuleEnabled(org, key, fullAccess = false) {
  const module = MODULES.find(item => item.key === key);
  if (!module || module.core || fullAccess) return true;
  const override = org?.settings?.module_overrides?.[key];
  if (override === true || override === false) return override;
  if (!isModuleEntitled(org?.plan || 'free', key)) return false;
  return org?.settings?.modules?.[key] !== false;
}

export function moduleStates(org, fullAccess = false) {
  return Object.fromEntries(MODULES.map(module => [module.key, isModuleEnabled(org, module.key, fullAccess)]));
}

const ROUTES = {
  '/schedule': 'schedule',
  '/location-history': 'gps',
  '/daily-reports': 'reports',
  '/payroll': 'payroll',
  '/leave': 'leave',
  '/forms': 'forms',
  '/my-forms': 'forms',
  '/chat': 'chat',
  '/audit-log': 'audit',
  '/assistant': 'assistant',
};

export function moduleForPath(pathname) {
  const cleanPath = String(pathname || '').split(/[?#]/)[0];
  const route = Object.keys(ROUTES).find(path => cleanPath === path || cleanPath.startsWith(`${path}/`));
  return route ? ROUTES[route] : null;
}
