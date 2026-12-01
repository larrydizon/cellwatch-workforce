import { readAll } from '@/lib/readAll';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link } from 'react-router-dom';
import { ClipboardList, ChevronRight } from 'lucide-react';
import moment from 'moment';

export default function FormsReminder({ user }) {
  const { data: assignments = [] } = useQuery({
    queryKey: ['my-outstanding-assignments', user?.email],
    queryFn: () => readAll(base44.entities.FormAssignment, { employee_email: user.email, status: { $in: ['pending', 'overdue'] } }, '-assigned_at'),
    enabled: !!user?.email,
  });

  if (assignments.length === 0) return null;

  const overdue = assignments.filter(a => a.due_date && moment(a.due_date).isBefore(moment(), 'day'));

  return (
    <Link to="/my-forms" className="block bg-card rounded-xl border border-border p-5 hover:shadow-md transition-shadow">
      <div className="flex items-center gap-4">
        <div className="h-12 w-12 rounded-full bg-warning/10 flex items-center justify-center flex-shrink-0">
          <ClipboardList className="h-6 w-6 text-warning" />
        </div>
        <div className="flex-1">
          <p className="font-semibold">Forms to complete</p>
          <p className="text-sm text-muted-foreground mt-0.5">
            {assignments.length} form{assignments.length > 1 ? 's' : ''} assigned to you
            {overdue.length > 0 && <span className="text-destructive font-medium"> · {overdue.length} overdue</span>}
          </p>
        </div>
        <ChevronRight className="h-5 w-5 text-muted-foreground" />
      </div>
    </Link>
  );
}