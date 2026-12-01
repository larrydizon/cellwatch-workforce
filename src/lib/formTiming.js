// When an assigned form must be completed relative to the shift.
export const TIMING_OPTIONS = [
  { value: 'none', label: 'Not required' },
  { value: 'before_clockin', label: 'Before clock-in' },
  { value: 'after_clockout', label: 'Before clock-out' },
];

export const TIMING_LABELS = {
  none: 'Not required',
  before_clockin: 'Before clock-in',
  after_clockout: 'Before clock-out',
};

export function formTiming(form) {
  const timing = form?.required_timing;
  if (timing === 'none' || timing === 'before_clockin' || timing === 'after_clockout') return timing;
  // Forms saved before the timing setting existed only carry the boolean flag.
  return form?.require_before_clockin ? 'before_clockin' : 'none';
}