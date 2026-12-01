import { readAll } from '@/lib/readAll';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link } from 'react-router-dom';
import { ClipboardList, ChevronRight, AlertTriangle } from 'lucide-react';
import moment from 'moment';
import { formTiming } from '@/lib/formTiming';

export default function FormsReminder({ user }) {
  const { data: assignments = [] } = useQuery({
    queryKey: ['my-outstanding-assignments', user?.email],
    queryFn: () => readAll(base44.entities.FormAssignment, { employee_email: user.email, status: { $in: ['pending', 'overdue'] } }, '-assigned_at'),
    enabled: !!user?.email,
  });

  // Safety checks the admin wants done during the shift
  const { data: templates = [] } = useQuery({
    queryKey: ['reminder-form-templates'],
    queryFn: () => readAll(base44.entities.FormTemplate, { is_active: true }),
    enabled: !!user?.email,
  });

  if (assignments.length === 0) return null;

  const overdue = assignments.filter(a => a.due_date && moment(a.due_date).isBefore(moment(), 'day'));
  const safetyDue = assignments.filter(a => {
    const template = templates.find(f => f.id === a.form_template_id);
    return !!template && formTiming(template) === 'after_clockin';
  });

  return (
    <Link to="/my-forms" className="block bg-card rounded-xl border border-border p-5 hover:shadow-md transition-shadow">
      <div className="flex items-center gap-4">
        <div className="h-12 w-12 rounded-full bg-warning/10 flex items-center justify-center flex-shrink-0">
          <ClipboardList className="h-6 w-6 text-warning" />
        </div>
        <div className="flex-1">
          <p className="font-semibold">{safetyDue.length > 0 ? 'Safety form due' : 'Forms to complete'}</p>
          <p className="text-sm text-muted-foreground mt-0.5">
            {assignments.length} form{assignments.length > 1 ? 's' : ''} assigned to you
            {overdue.length > 0 && <span className="text-destructive font-medium"> · {overdue.length} overdue</span>}
          </p>
          {safetyDue.length > 0 && (
            <p className="text-xs font-medium text-warning mt-1 flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5" />
              Complete it during your shift — you can keep working and still clock out
            </p>
          )}
        </div>
        <ChevronRight className="h-5 w-5 text-muted-foreground" />
      </div>
    </Link>
  );
}