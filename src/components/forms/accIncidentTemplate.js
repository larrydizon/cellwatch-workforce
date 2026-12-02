// ACC workplace injury & incident reporting template.
// Records what a New Zealand business needs to lodge an ACC claim and to keep
// an accident register under the Health and Safety at Work Act 2015.

function q(label, type = 'yes_no', options = [], required = true) {
  return {
    id: `acc_${Math.random().toString(36).slice(2, 8)}`,
    label,
    type,
    required,
    options,
  };
}

export const ACC_INCIDENT_TEMPLATE = {
  formType: 'incident',
  frequency: 'daily',
  universal: true,
  title: 'ACC Injury & Incident Report',
  description:
    'Workplace injury and incident record for ACC claims and HSWA 2015 record keeping. Complete as soon as possible after an injury, near miss or notifiable event.',
  questions: [
    // Person reporting
    q('Person completing this report (full name and role)', 'text'),
    q('Date and time of the incident (DD/MM/YYYY, HH:MM)', 'text'),
    q('Exact location / site address where the incident occurred', 'text'),
    q('Job or task being performed at the time', 'text'),
    q('Who was injured or involved? (name, role, and whether they are staff, contractor or visitor)', 'text'),
    q('Type of incident', 'select', [
      'Injury / accident',
      'Near miss (no injury)',
      'Serious injury, illness or dangerous occurrence (notifiable)',
      'Property or equipment damage',
      'Environmental incident',
    ]),

    // Injury details
    q('Was anyone injured?'),
    q('Body part(s) affected', 'checkbox', [
      'Head / face',
      'Eye(s)',
      'Neck',
      'Shoulder',
      'Arm / elbow',
      'Wrist / hand / fingers',
      'Back / spine',
      'Chest / ribs',
      'Hip / pelvis',
      'Leg / knee',
      'Ankle / foot',
      'Internal / multiple',
      'Not applicable',
    ]),
    q('Nature of the injury or illness', 'checkbox', [
      'Cut / laceration',
      'Strain / sprain',
      'Fracture / broken bone',
      'Bruise / contusion',
      'Burn or scald',
      'Foreign body in eye',
      'Concussion / head knock',
      'Chemical exposure',
      'Respiratory / illness',
      'Psychological harm',
      'Not applicable',
    ]),
    q('Severity of the injury', 'select', [
      'First aid only',
      'Medical treatment required',
      'Hospital / emergency department',
      'Lost time injury (unable to work)',
      'Not applicable',
    ]),
    q('First aid or treatment given on site (who treated them and what was done)', 'textarea', [], false),
    q('Was the person seen by a doctor, medical centre or hospital?'),
    q('Is the person off work or on restricted duties? Estimated days and duties', 'text', [], false),

    // How it happened
    q('Describe what happened (sequence of events, task and equipment involved)', 'textarea'),
    q('What caused or contributed to the incident? (root cause)', 'textarea'),
    q('Were there any witnesses?'),
    q('Witness names and contact numbers', 'textarea', [], false),
    q('Was correct PPE being worn for the task?'),
    q('Had a pre-start check or hazard assessment been completed for this task?'),
    q('Was the task covered by an agreed safe work method or SWMS?'),

    // ACC claim
    q('Is an ACC claim being made for this injury?', 'select', [
      'Yes — claim to be lodged',
      'No',
      'Unsure',
    ]),
    q('ACC claim number (if already lodged)', 'text', [], false),
    q('Date the ACC claim was lodged (DD/MM/YYYY)', 'text', [], false),

    // Notifications and register
    q('Was the incident reported to the manager or supervisor immediately?'),
    q('Time the manager or supervisor was notified', 'text', [], false),
    q('Is this a notifiable event under HSWA 2015? (serious injury, illness or dangerous occurrence)', 'select', [
      'No',
      'Yes — WorkSafe must be notified',
      'Unsure',
    ]),
    q('If notifiable, has WorkSafe been notified? (WorkSafe 0800 030 040)', 'select', [
      'Not applicable',
      'Yes — notified',
      'No — notification pending',
    ]),
    q('Has the incident been entered in the accident register?'),
    q('Was the injured person given a copy of this report?'),

    // Actions
    q('Immediate action taken to make the area or task safe', 'textarea'),
    q('Corrective actions required (include who is responsible and the due date)', 'textarea'),
    q('Additional notes or follow-up required', 'textarea', [], false),
    q('I confirm this report is accurate and complete to the best of my knowledge', 'signature'),
  ],
};