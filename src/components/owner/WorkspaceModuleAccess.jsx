import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { MODULES } from '@/lib/modules';
import WorkspaceModuleRow from './WorkspaceModuleRow';

export default function WorkspaceModuleAccess({ tenant, onSaved }) {
  const [access, setAccess] = useState(tenant?.module_access || {});
  const [busy, setBusy] = useState('');

  useEffect(() => setAccess(tenant?.module_access || {}), [tenant?.id, tenant?.module_access]);

  const change = async (key, mode) => {
    setBusy(key);
    try {
      const response = await base44.functions.invoke('ownerConsole', {
        action: 'set_module_access',
        organization_id: tenant.id,
        module_key: key,
        mode,
      });
      setAccess(response.data.module_access || {});
      toast.success('Module access updated');
      onSaved();
    } catch (error) {
      toast.error(error.response?.data?.error || error.message || 'Could not update module access');
    } finally {
      setBusy('');
    }
  };

  return (
    <div>
      <p className="text-sm font-medium">Subscriber module access</p>
      <p className="text-xs text-muted-foreground mb-2">
        Plan default follows billing. Force on or off overrides the subscriber plan.
      </p>
      {MODULES.map((module) => (
        <WorkspaceModuleRow
          key={module.key}
          module={module}
          access={access[module.key]}
          busy={busy === module.key}
          onChange={(mode) => change(module.key, mode)}
        />
      ))}
    </div>
  );
}
