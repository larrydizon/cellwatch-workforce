import React from 'react';
import { useOutletContext } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import AssistantChat from '@/components/assistant/AssistantChat';
import KnowledgeSourcesPanel from '@/components/assistant/KnowledgeSourcesPanel';

export default function CompanyAssistant() {
  const { user, orgState } = /** @type {{ user: any, orgState: any }} */ (useOutletContext());
  const isAdmin = orgState?.isPlatformOwner === true || ['admin', 'operations_manager'].includes(user?.role);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" /> Company Assistant
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          {isAdmin
            ? 'Ask about company operations, people, jobs and policies. Your answers use company-wide records.'
            : 'Ask about your own schedule, jobs, time, forms, leave and recorded locations. Other employees’ records stay private.'}
        </p>
      </div>

      <div className={`grid gap-5 items-start ${isAdmin ? 'lg:grid-cols-3' : ''}`}>
        <div className={isAdmin ? 'lg:col-span-2' : ''}>
          <AssistantChat isAdmin={isAdmin} />
        </div>
        {isAdmin && <KnowledgeSourcesPanel user={user} />}
      </div>
    </div>
  );
}