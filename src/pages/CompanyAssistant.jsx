import React from 'react';
import { useOutletContext } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import AssistantChat from '@/components/assistant/AssistantChat';
import KnowledgeSourcesPanel from '@/components/assistant/KnowledgeSourcesPanel';

export default function CompanyAssistant() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());
  const isAdmin = ['admin', 'operations_manager'].includes(user?.role);

  if (!isAdmin) {
    return (
      <div className="text-center py-20 text-muted-foreground">
        <Sparkles className="h-12 w-12 mx-auto mb-4 opacity-30" />
        <p>The company assistant is for company admins.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" /> Company Assistant
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Ask about your people, jobs and policies. Add your own website and documents so answers use your company’s words.
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2">
          <AssistantChat />
        </div>
        <KnowledgeSourcesPanel user={user} />
      </div>
    </div>
  );
}