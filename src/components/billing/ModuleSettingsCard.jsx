import React, { useState } from 'react';
import { Puzzle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { MODULES, isModuleEnabled, isModuleEntitled } from '@/lib/modules';
import { saveOrgSettings } from '@/lib/orgSettings';
import { base44 } from '@/api/base44Client';

export default function ModuleSettingsCard({ org, canEdit, fullAccess = false }) {
  const queryClient = useQueryClient();
  const [savingKey, setSavingKey] = useState(null);

  const toggle = async (key, enabled) => {
    setSavingKey(key);
    try {
      await saveOrgSettings(base44, org.id, {
        modules: { ...(org.settings?.modules || {}), [key]: enabled },
      });
      await queryClient.invalidateQueries({ queryKey: ['my-org', org.id] });
      toast.success(`${MODULES.find(item => item.key === key)?.name} ${enabled ? 'enabled' : 'disabled'}`);
    } catch (error) {
      toast.error(error?.message || 'Could not update module');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Puzzle className="h-4 w-4 text-primary" /> Company Modules
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {fullAccess
            ? 'Platform-owner access keeps every module available in this workspace.'
            : 'Timekeeping is always active. Optional modules can be turned off company-wide when included in your plan.'}
        </p>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {MODULES.map(module => {
          const entitled = fullAccess || isModuleEntitled(org.plan, module.key);
          const enabled = isModuleEnabled(org, module.key, fullAccess);
          return (
            <div key={module.key} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{module.name}</p>
                  {module.core && <Badge variant="secondary">Core</Badge>}
                  {fullAccess && !module.core && <Badge variant="secondary">Platform access</Badge>}
                  {!entitled && <Badge variant="outline">{module.minimumPlan}+ required</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">{module.description}</p>
              </div>
              <Switch
                checked={enabled}
                disabled={!canEdit || fullAccess || module.core || !entitled || savingKey === module.key}
                onCheckedChange={value => toggle(module.key, value)}
                aria-label={`Enable ${module.name}`}
              />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
