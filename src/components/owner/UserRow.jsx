import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function UserRow({ user, onEdit }) {
  const joined = user.created_date
    ? new Date(user.created_date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : '—';

  return (
    <tr className="border-b border-border last:border-0 hover:bg-accent/40 transition-colors">
      <td className="px-4 py-3">
        <p className="text-sm font-medium">{user.full_name}</p>
        <p className="text-xs text-muted-foreground">{user.email}</p>
      </td>
      <td className="px-4 py-3 text-sm">
        {user.organization_name || <span className="text-warning">No workspace</span>}
      </td>
      <td className="px-4 py-3">
        {user.pending ? (
          <Badge variant="outline" className="border-warning/40 text-warning">Invited</Badge>
        ) : (
          <Badge
            variant="outline"
            className={cn('capitalize', user.role === 'admin' && 'border-primary/40 text-primary')}
          >
            {user.role}
          </Badge>
        )}
      </td>
      <td className="px-4 py-3 text-sm text-muted-foreground">{user.user_level || '—'}</td>
      <td className="px-4 py-3 text-sm text-muted-foreground">
        {user.pending ? 'Awaiting sign-in' : joined}
      </td>
      <td className="px-4 py-3 text-right">
        {!user.pending && (
          <Button variant="ghost" size="sm" className="gap-2" onClick={() => onEdit(user)}>
            <Pencil className="h-4 w-4" />
            Edit
          </Button>
        )}
      </td>
    </tr>
  );
}