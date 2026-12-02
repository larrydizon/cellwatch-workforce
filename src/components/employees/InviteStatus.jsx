import React from 'react';
import { Badge } from '@/components/ui/badge';

export default function InviteStatus({ employee }) {
  if (!employee.invite_status) return null;
  const failed = employee.invite_status === 'failed';
  return <div className="mt-2 space-y-1 text-xs">
    <Badge variant={failed ? 'destructive' : 'outline'}>
      {employee.invite_status === 'sent' ? 'Invite sent' : failed ? 'Invite failed' : 'Invite not yet confirmed'}
    </Badge>
    {employee.invite_status === 'sent' && employee.invite_sent_at && <p className="text-muted-foreground">{new Date(employee.invite_sent_at).toLocaleString()}</p>}
    {failed && <p role="alert" className="text-destructive break-words">{employee.invite_error || 'No error detail was returned.'}</p>}
  </div>;
}
