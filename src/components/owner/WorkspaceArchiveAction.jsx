import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Archive, ArchiveRestore, AlertTriangle } from 'lucide-react';

export default function WorkspaceArchiveAction({ tenant, onDone }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const archived = !!tenant?.is_archived;

  const run = async () => {
    setBusy(true);
    try {
      await base44.functions.invoke('ownerConsole', {
        action: archived ? 'restore_workspace' : 'archive_workspace',
        organization_id: tenant.id,
      });
      toast.success(archived ? `${tenant.name} restored` : `${tenant.name} archived. Nothing was deleted.`);
      setConfirming(false);
      onDone();
    } catch (error) {
      toast.error(error.response?.data?.error || error.message || 'Could not update this workspace');
    }
    setBusy(false);
  };

  return (
    <div className="rounded-lg border border-border bg-background/40 p-4 space-y-3">
      <div className="flex items-start gap-2">
        <AlertTriangle className="h-4 w-4 text-warning mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-medium">{archived ? 'This workspace is archived' : 'Archive instead of delete'}</p>
          <p className="text-xs text-muted-foreground">
            {archived
              ? 'Its people and records are untouched. Restoring brings it back to the active list.'
              : 'Archiving hides the workspace and keeps every person, job and record. You can restore it from the Archived view at any time.'}
          </p>
        </div>
      </div>

      {confirming ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="destructive" size="sm" onClick={run} disabled={busy}>
            {busy ? 'Saving…' : archived ? 'Yes, restore workspace' : 'Yes, archive workspace'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button variant="outline" size="sm" className="gap-2" onClick={() => setConfirming(true)}>
          {archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
          {archived ? 'Restore workspace' : 'Archive workspace'}
        </Button>
      )}
    </div>
  );
}