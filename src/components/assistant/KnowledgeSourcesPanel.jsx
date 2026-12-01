import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Globe, FileText, Trash2, RefreshCw, Upload, Plus, Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

export default function KnowledgeSourcesPanel({ user }) {
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(null);

  const { data: sources = [], isLoading } = useQuery({
    queryKey: ['knowledge-sources', user?.organization_id],
    queryFn: () => base44.entities.KnowledgeSource.filter({ organization_id: user.organization_id }, '-created_date', 50),
    enabled: !!user?.organization_id,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['knowledge-sources', user?.organization_id] });

  const addWebsite = async () => {
    if (!url.trim()) { toast.error('Paste a website address first'); return; }
    setBusy('website');
    try {
      await base44.functions.invoke('companyAssistant', {
        action: 'add_source',
        source_type: 'website',
        title: title.trim() || url.trim(),
        url: url.trim(),
      });
      toast.success('Website added to company knowledge');
      setTitle('');
      setUrl('');
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Could not read that website');
    }
    setBusy(null);
  };

  const readFileAsBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.readAsDataURL(file);
  });

  const uploadDocument = async (file) => {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) { toast.error('Documents up to 6 MB can be added'); return; }
    setBusy('document');
    try {
      const file_base64 = await readFileAsBase64(file);
      await base44.functions.invoke('companyAssistant', {
        action: 'add_source',
        source_type: 'document',
        title: file.name,
        file_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        file_base64,
      });
      toast.success('Document added to company knowledge');
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Could not read that document');
    }
    if (fileRef.current) fileRef.current.value = '';
    setBusy(null);
  };

  const refreshSource = async (source) => {
    setBusy(source.id);
    try {
      await base44.functions.invoke('companyAssistant', { action: 'refresh_source', id: source.id });
      toast.success('Source re-read');
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Could not refresh that source');
    }
    setBusy(null);
  };

  const removeSource = async (source) => {
    if (!window.confirm(`Remove “${source.title}” from company knowledge?`)) return;
    setBusy(source.id);
    try {
      await base44.functions.invoke('companyAssistant', { action: 'delete_source', id: source.id });
      toast.success('Source removed');
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Could not remove that source');
    }
    setBusy(null);
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-4">
      <div>
        <p className="text-sm font-medium">Company knowledge</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          Add your website and documents so the assistant answers in your company’s own words.
        </p>
      </div>

      <div className="space-y-2">
        <Input
          placeholder="Label (optional)"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-9"
        />
        <div className="flex gap-2">
          <Input
            placeholder="https://yourcompany.co.nz/policies"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className="h-9"
          />
          <Button size="sm" className="h-9 gap-1.5 shrink-0" onClick={addWebsite} disabled={busy !== null}>
            {busy === 'website' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Add
          </Button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.txt,.md,.csv,.docx,.png,.jpg,.jpeg"
          className="hidden"
          onChange={(event) => uploadDocument(event.target.files?.[0])}
        />
        <Button
          variant="outline"
          size="sm"
          className="w-full gap-2"
          onClick={() => fileRef.current?.click()}
          disabled={busy !== null}
        >
          {busy === 'document' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          Upload a document
        </Button>
        <p className="text-[11px] text-muted-foreground">Documents are stored privately (only your company can use them).</p>
      </div>

      <div className="border-t border-border pt-3 space-y-2">
        {isLoading && <p className="text-xs text-muted-foreground">Loading sources…</p>}
        {!isLoading && sources.length === 0 && (
          <p className="text-xs text-muted-foreground">No sources yet. The assistant still uses your live company data.</p>
        )}
        {sources.map((source) => (
          <div key={source.id} className="rounded-lg border border-border p-2.5">
            <div className="flex items-start gap-2">
              {source.source_type === 'website'
                ? <Globe className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                : <FileText className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{source.title}</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {source.source_type === 'website' ? source.url : source.file_name || 'Document'}
                </p>
                {source.status === 'failed' && (
                  <p className="text-[11px] text-destructive flex items-center gap-1 mt-1">
                    <AlertCircle className="h-3 w-3" /> {source.error || 'Could not read this source'}
                  </p>
                )}
              </div>
              <Badge variant="outline" className="shrink-0 text-[10px]">
                {source.character_count ? `${Math.round(source.character_count / 100) / 10}k` : '—'}
              </Badge>
            </div>
            <div className="flex items-center gap-1 mt-2">
              {source.source_type === 'website' && (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1" onClick={() => refreshSource(source)} disabled={busy !== null}>
                  <RefreshCw className={busy === source.id ? 'h-3 w-3 animate-spin' : 'h-3 w-3'} /> Re-read
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs gap-1 text-destructive hover:text-destructive hover:bg-destructive/10 ml-auto"
                onClick={() => removeSource(source)}
                disabled={busy !== null}
              >
                <Trash2 className="h-3 w-3" /> Remove
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}