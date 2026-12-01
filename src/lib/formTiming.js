// When an assigned form must be completed relative to the shift.
export const TIMING_OPTIONS = [
  { value: 'none', label: 'Off' },
  { value: 'before_clockin', label: 'Before clock-in' },
  { value: 'after_clockin', label: 'After clock-in' },
];

export const TIMING_LABELS = {
  none: 'Off',
  before_clockin: 'Before clock-in',
  after_clockin: 'After clock-in',
};

export function formTiming(form) {
  const timing = form?.required_timing;
  if (timing === 'none' || timing === 'before_clockin') return timing;
  // Forms saved before this setting existed may still say "before clock-out";
  // that check now runs during the shift and never blocks clock-out.
  if (timing === 'after_clockin' || timing === 'after_clockout') return 'after_clockin';
  // Older forms only carry the boolean flag.
  return form?.require_before_clockin ? 'before_clockin' : 'none';
}