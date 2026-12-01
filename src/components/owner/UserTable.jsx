import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import UserRow from '@/components/owner/UserRow';
import EditUserDialog from '@/components/owner/EditUserDialog';

export default function UserTable({ users, workspaces, loading, search, onSearchChange, workspace, onWorkspaceChange, onChanged }) {
  const [selected, setSelected] = useState(null);

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="p-4 border-b border-border flex flex-wrap items-center gap-3 justify-between">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9 h-9"
            placeholder="Search name, email or workspace"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={workspace} onValueChange={onWorkspaceChange}>
            <SelectTrigger className="h-9 w-[220px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All workspaces</SelectItem>
              {(workspaces || []).map((item) => (
                <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {loading ? 'Loading…' : `${users.length} accounts`}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px]">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">User</th>
              <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">Workspace</th>
              <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">App role</th>
              <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">Access level</th>
              <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground uppercase tracking-wide">Joined</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <UserRow key={user.id} user={user} onEdit={setSelected} />
            ))}
          </tbody>
        </table>
      </div>

      {!loading && users.length === 0 && (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">No accounts match this view.</p>
      )}

      <EditUserDialog
        user={selected}
        workspaces={workspaces || []}
        onOpenChange={(open) => !open && setSelected(null)}
        onSaved={onChanged}
      />
    </div>
  );
}