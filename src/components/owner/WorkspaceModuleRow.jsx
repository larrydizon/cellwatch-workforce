import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function WorkspaceModuleRow({ module, access, busy, onChange }) {
  const core = module.core;
  const mode = core ? 'enabled' : access?.mode || 'default';
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-border last:border-0">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">{module.name}</p>
          <Badge variant={access?.effective ? 'secondary' : 'outline'}>
            {access?.effective ? 'Available' : 'Blocked'}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">{module.description}</p>
      </div>
      <Select value={mode} onValueChange={onChange} disabled={core || busy}>
        <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="default">Plan default</SelectItem>
          <SelectItem value="enabled">Force on</SelectItem>
          <SelectItem value="disabled">Force off</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
