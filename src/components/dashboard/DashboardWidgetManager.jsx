import React, { useMemo, useState } from 'react';
import { Settings2, Plus, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { saveOrgSettings } from '@/lib/orgSettings';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export const DASHBOARD_WIDGETS = [
  { key: 'active_workers', label: 'Active workers' },
  { key: 'todays_work', label: "Today's work" },
  { key: 'live_map', label: 'Live field map' },
  { key: 'force_clockout', label: 'Force clock-out' },
  { key: 'workforce_calendar', label: 'Schedule & clock-ins calendar' },
];

export function widgetIsVisible(settings, key) {
  return settings?.visibility?.[key] !== false;
}

export default function DashboardWidgetManager({ organizationId, settings }) {
  const queryClient = useQueryClient();
  const current = useMemo(() => settings?.dashboard_widgets || {}, [settings]);
  const [saving, setSaving] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');

  const persist = async (next, action) => {
    setSaving(action);
    try {
      await saveOrgSettings(base44, organizationId, { dashboard_widgets: next });
      await queryClient.invalidateQueries({ queryKey: ['my-org', organizationId] });
      toast.success('Dashboard updated');
      return true;
    } catch {
      toast.error('Could not update dashboard');
      return false;
    } finally {
      setSaving('');
    }
  };

  const toggle = (key, checked) => persist({
    ...current,
    visibility: { ...(current.visibility || {}), [key]: checked },
  }, key);

  const addWidget = async () => {
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle || !cleanContent) {
      toast.error('Add a title and content');
      return;
    }
    const custom = [
      ...(current.custom || []),
      { id: String(Date.now()), title: cleanTitle, content: cleanContent, url: url.trim() },
    ];
    if (await persist({ ...current, custom }, 'custom')) {
      setTitle('');
      setContent('');
      setUrl('');
    }
  };

  const removeWidget = (id) => persist({
    ...current,
    custom: (current.custom || []).filter((widget) => widget.id !== id),
  }, id);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <Settings2 className="h-4 w-4" /> Customize dashboard
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Dashboard widgets</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Choose which operational widgets admins see.</p>
          {DASHBOARD_WIDGETS.map((widget) => (
            <div key={widget.key} className="flex items-center justify-between rounded-lg border p-3">
              <Label htmlFor={'widget-' + widget.key}>{widget.label}</Label>
              <Switch
                id={'widget-' + widget.key}
                checked={widgetIsVisible(current, widget.key)}
                disabled={!!saving}
                onCheckedChange={(checked) => toggle(widget.key, checked)}
              />
            </div>
          ))}
        </div>

        <div className="space-y-3 border-t pt-4">
          <div>
            <h3 className="font-medium">Create a custom widget</h3>
            <p className="text-xs text-muted-foreground">Add a company note or useful link to the admin dashboard.</p>
          </div>
          <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Widget title" />
          <Textarea value={content} onChange={(event) => setContent(event.target.value)} placeholder="Message or instructions" />
          <Input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Optional https:// link" />
          <Button onClick={addWidget} disabled={!!saving} className="gap-1.5">
            <Plus className="h-4 w-4" /> Add widget
          </Button>

          {(current.custom || []).map((widget) => (
            <div key={widget.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0">
                <p className="font-medium">{widget.title}</p>
                <p className="line-clamp-2 text-xs text-muted-foreground">{widget.content}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                title="Delete widget"
                disabled={!!saving}
                onClick={() => removeWidget(widget.id)}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
