import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';

export default function SavedAnswers({ form, jobId, onUse, onClear }) {
  const [confirmed, setConfirmed] = useState(false);
  const prestart = form?.form_type === 'prestart';
  const {data, isLoading, isError} = useQuery({
    queryKey: ['saved-form-answers', form?.id, jobId],
    queryFn: async () => (await base44.functions.invoke('submitForm', {action: 'saved_answers', form_template_id: form.id, job_id: jobId || undefined})).data,
    enabled: !!form?.id && (!prestart || !!jobId),
    staleTime: 0,
  });
  if (isLoading) return <p role="status" className="text-xs text-muted-foreground">Checking saved answers…</p>;
  if (isError) return <p role="alert" className="text-xs text-destructive">Saved answers could not be loaded. You can still fill out the form below.</p>;
  if (!data?.saved) return <p className="text-xs text-muted-foreground">{prestart ? 'No matching pre-start from yesterday for this job. Complete today’s form below.' : 'Your answers will be saved for quick filling next time.'}</p>;
  return <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
    <p className="font-medium text-sm">Quick fill from {prestart ? 'yesterday' : 'your last saved form'}</p>
    {prestart && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed}
      onChange={e => {setConfirmed(e.target.checked); if (!e.target.checked) onClear();}} />
      I have checked this job site today and there are no new hazards.</label>}
    <Button type="button" variant="outline" disabled={prestart && !confirmed}
      onClick={() => onUse(data.saved, prestart && confirmed)}>Use saved answers</Button>
    <p className="text-xs text-muted-foreground">Review and change anything that differs today. Signatures and dates must be completed again. Submit to save a new record.</p>
  </div>;
}
