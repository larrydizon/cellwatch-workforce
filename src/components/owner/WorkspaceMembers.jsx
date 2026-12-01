import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';

export default function WorkspaceMembers({ organizationId }) {
  const { data, isLoading } = useQuery({
    queryKey: ['owner-workspace-members', organizationId],
    queryFn: async () => {
      const response = await base44.functions.invoke('ownerConsole', {
        action: 'list_users',
        organization_id: organizationId,
      });
      return response.data;
    },
    enabled: !!organizationId,
    retry: false,
  });

  const users = data?.users || [];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">People in this workspace</p>
        <span className="text-xs text-muted-foreground">{isLoading ? 'Loading…' : `${users.length} accounts`}</span>
      </div>
      <div className="rounded-lg border border-border divide-y divide-border max-h-56 overflow-y-auto">
        {users.map((user) => (
          <div key={user.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className="text-sm truncate">{user.full_name}</p>
              <p className="text-xs text-muted-foreground truncate">{user.email}</p>
            </div>
            <Badge variant="outline" className="capitalize shrink-0">{user.role}</Badge>
          </div>
        ))}
        {!isLoading && users.length === 0 && (
          <p className="px-3 py-4 text-xs text-muted-foreground">No signed-up accounts yet.</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Accounts appear here once the person signs in. Invited people are linked to this workspace automatically.
      </p>
    </div>
  );
}