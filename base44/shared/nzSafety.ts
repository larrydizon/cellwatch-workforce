export const NZ_SAFETY = {
  "version": "NZ-2026-12-02",
  "sources": [
    {
      "title": "WorkSafe: General risk and workplace management, part 2",
      "url": "https://www.worksafe.govt.nz/managing-health-and-safety/businesses/general-requirements-for-workplaces/general-risk-and-workplace-management-part-2/"
    },
    {
      "title": "WorkSafe: General risk and workplace management, part 1",
      "url": "https://www.worksafe.govt.nz/managing-health-and-safety/businesses/general-requirements-for-workplaces/general-risk-and-workplace-management-part-1/"
    },
    {
      "title": "WorkSafe: Workplace emergency plans",
      "url": "https://www.worksafe.govt.nz/managing-health-and-safety/businesses/general-requirements-for-workplaces/emergency-plans/"
    }
  ],
  "questions": [
    {
      "id": "nz_work",
      "label": "Describe today's tasks, work area and other crews or members of the public who may be affected.",
      "type": "textarea",
      "required": true,
      "options": []
    },
    {
      "id": "nz_hazards",
      "label": "Identify today's hazards and changes: weather, ground, traffic, services, heights, plant, substances, noise, dust and manual tasks as applicable. Describe any new hazards.",
      "type": "textarea",
      "required": true,
      "options": []
    },
    {
      "id": "nz_controls",
      "label": "How have risks been eliminated where reasonably practicable? For remaining risks, describe substitution, isolation or engineering controls, then procedures and suitable PPE.",
      "type": "textarea",
      "required": true,
      "options": []
    },
    {
      "id": "nz_coordination",
      "label": "Who was consulted about the work and controls (workers, supervisor and other businesses sharing the site)? Record the briefing and any unresolved concerns.",
      "type": "textarea",
      "required": true,
      "options": []
    },
    {
      "id": "nz_equipment",
      "label": "Record the equipment checks, competence or supervision, task permits and PPE needed for this work. Identify defective equipment taken out of service. Use 'not applicable' with a reason where appropriate.",
      "type": "textarea",
      "required": true,
      "options": []
    },
    {
      "id": "nz_emergency",
      "label": "Confirm the site address for responders, emergency contact, first aider, assembly point, evacuation arrangements and communication/check-ins for lone or remote work. Call 111 for an emergency.",
      "type": "textarea",
      "required": true,
      "options": []
    },
    {
      "id": "nz_changes",
      "label": "Record incidents, near misses, failed controls or changes since the previous shift and the action taken. If none, state 'none after checking today'.",
      "type": "textarea",
      "required": true,
      "options": []
    },
    {
      "id": "nz_fitness",
      "label": "Can you perform today's work safely, including fatigue and any impairment that affects the task? Raise concerns privately with your supervisor; do not enter medical diagnoses here.",
      "type": "select",
      "options": [
        "Yes, safe for the planned tasks",
        "No, discuss controls with supervisor before work"
      ],
      "fresh": true,
      "required": true
    },
    {
      "id": "nz_ready",
      "label": "Have today's hazards and controls been reviewed, required arrangements confirmed, and any unresolved safety concerns addressed before starting work?",
      "type": "select",
      "options": [
        "Yes - ready to start safely",
        "No - stop and contact the supervisor"
      ],
      "fresh": true,
      "required": true
    },
    {
      "id": "nz_acknowledgement",
      "label": "Today's clock-in signature: I have reviewed these answers and controls with the relevant people and will stop and seek help if conditions become unsafe.",
      "type": "signature",
      "fresh": true,
      "required": true,
      "options": []
    }
  ]
};
export function nzSafetyForm(form: any) {
 if (!form || !['prestart','health_safety'].includes(form.form_type)) return form;
 const original = (form.questions || []).filter(q => !String(q.id).startsWith('nz_')).map(q => ({...q,
 label: /Has all equipment been inspected and tagged/i.test(q.label) ? 'Has equipment been checked and maintained for its intended use, with inspection or certification where required?' : /free from alcohol, drugs, or medication effects/i.test(q.label) ? 'Are you able to do the planned work safely without impairment? Discuss any concern privately with your supervisor.' : q.label}));
 return {...form, questions: [...original, ...NZ_SAFETY.questions], guidance_version: NZ_SAFETY.version, guidance_sources: NZ_SAFETY.sources};
}

