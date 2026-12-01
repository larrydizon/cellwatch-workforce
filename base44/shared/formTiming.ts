// When an assigned form must be completed relative to the shift.

export type FormTiming = 'none' | 'before_clockin' | 'after_clockout';

export function formTiming(form: any): FormTiming {
  const timing = form?.required_timing;
  if (timing === 'none' || timing === 'before_clockin' || timing === 'after_clockout') return timing;
  // Forms saved before the timing setting existed only carry the boolean flag.
  return form?.require_before_clockin ? 'before_clockin' : 'none';
}