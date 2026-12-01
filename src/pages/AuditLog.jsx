import React from 'react';
import { useOutletContext } from 'react-router-dom';
import AuditFeed from '@/components/audit/AuditFeed';
import PageHeader from '@/components/common/PageHeader';

export default function AuditLog() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        subtitle="Every key action across billing, seats, payroll and system jobs"
      />

      <div className="bg-card rounded-lg border border-border overflow-hidden">
        <AuditFeed
          organizationId={user?.organization_id}
          limit={200}
          showFilters
          actorEmail={user?.email}
        />
      </div>
    </div>
  );
}