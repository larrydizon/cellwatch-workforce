// When an assigned form must be completed relative to the shift.

export type FormTiming = 'none' | 'before_clockin' | 'after_clockin';

export function formTiming(form: any): FormTiming {
  const timing = form?.required_timing;
  if (timing === 'none' || timing === 'before_clockin') return timing;
  // Forms saved before this setting existed may still say "before clock-out";
  // that check now runs during the shift and never blocks clock-out.
  if (timing === 'after_clockin' || timing === 'after_clockout') return 'after_clockin';
  // Older forms only carry the boolean flag.
  return form?.require_before_clockin ? 'before_clockin' : 'none';
}