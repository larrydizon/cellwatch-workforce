import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';

export default function SavedAnswers({ form, jobId, onUse, onClear }) {
  const [hazardAnswer, setHazardAnswer] = useState('');
  const prestart = form?.form_type === 'prestart';
  const { data, isLoading, isError } = useQuery({
    queryKey: ['saved-form-answers', form?.id, jobId],
    queryFn: async () => (await base44.functions.invoke('submitForm', {
      action: 'saved_answers',
      form_template_id: form.id,
      job_id: jobId || undefined,
    })).data,
    enabled: !!form?.id && (!prestart || !!jobId),
    staleTime: 0,
  });

  if (isLoading) return <p role="status" className="text-xs text-muted-foreground">Checking yesterday’s form…</p>;
  if (isError) return <p role="alert" className="text-xs text-destructive">Yesterday’s answers could not be loaded. Complete today’s form below.</p>;
  if (!data?.saved) return <p className="text-xs text-muted-foreground">{prestart ? 'No matching pre-start from yesterday for this job. Complete today’s form below.' : 'Your answers will be saved for quick filling next time.'}</p>;

  if (!prestart) {
    return (
      <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
        <p className="font-medium text-sm">Use your last saved answers?</p>
        <Button type="button" variant="outline" onClick={() => onUse(data.saved, false)}>Use saved answers</Button>
        <p className="text-xs text-muted-foreground">Review the answers and complete a new signature before submitting.</p>
      </div>
    );
  }

  const choose = (answer) => {
    setHazardAnswer(answer);
    if (answer === 'no') onUse(data.saved, true);
    else onClear();
  };

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-3 dark:border-amber-900 dark:bg-amber-950/20">
      <div>
        <p className="font-medium text-sm">Yesterday’s pre-start is available</p>
        <p className="mt-1 text-sm">Have any new hazards or changed site conditions been identified today?</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant={hazardAnswer === 'no' ? 'default' : 'outline'} onClick={() => choose('no')}>
          No — reuse yesterday
        </Button>
        <Button type="button" variant={hazardAnswer === 'yes' ? 'destructive' : 'outline'} onClick={() => choose('yes')}>
          Yes — update form
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {hazardAnswer === 'no'
          ? 'Yesterday’s work details, hazards and controls are loaded. Complete today’s safety confirmations and sign again.'
          : hazardAnswer === 'yes'
            ? 'Complete today’s form with the new hazards and controls, then sign.'
            : 'Choose an answer before continuing.'}
      </p>
    </div>
  );
}
