import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Plus, Search, MapPin, Users, Clock, Briefcase, LayoutGrid, List, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { useOutletContext } from 'react-router-dom';
import JobKanban from '@/components/jobs/JobKanban';
import JobDetailModal from '@/components/jobs/JobDetailModal';

const statusColors = {
  new: "bg-blue-50 text-blue-700 border-blue-200",
  scheduled: "bg-violet-50 text-violet-700 border-violet-200",
  in_progress: "bg-amber-50 text-amber-700 border-amber-200",
  waiting: "bg-orange-50 text-orange-700 border-orange-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelled: "bg-red-50 text-red-700 border-red-200",
  invoiced: "bg-slate-50 text-slate-700 border-slate-200",
};

const priorityColors = {
  low: "bg-slate-50 text-slate-600",
  medium: "bg-blue-50 text-blue-600",
  high: "bg-orange-50 text-orange-600",
  urgent: "bg-red-50 text-red-600",
};

export default function Jobs() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());
  const isAdmin = ['admin', 'operations_manager', 'supervisor'].includes(user?.role);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [view, setView] = useState('list');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState(null);
  const [form, setForm] = useState({ title: '', client_name: '', site_address: '', scope_of_work: '', priority: 'medium', status: 'new', job_type: 'other', estimated_hours: '', open_to_all: false });
  const queryClient = useQueryClient();

  const { data: jobs = [], isLoading } = useQuery({
    queryKey: ['jobs', user?.email],
    queryFn: () => base44.entities.Job.list('-created_date', 100),
    enabled: !!user?.email,
  });

  const createMutation = useMutation({
    mutationFn: /** @param {any} data */ (data) => base44.entities.Job.create({
      ...data,
      organization_id: user.organization_id,
      job_number: `CW-${Date.now().toString(36).toUpperCase()}`,
      estimated_hours: data.estimated_hours ? Number(data.estimated_hours) : undefined,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      setCreateOpen(false);
      setForm({ title: '', client_name: '', site_address: '', scope_of_work: '', priority: 'medium', status: 'new', job_type: 'other', estimated_hours: '', open_to_all: false });
      toast.success('Job created');
    },
  });

  const statusMutation = useMutation({
    mutationFn: /** @param {any} input */ ({ id, status }) => base44.entities.Job.update(id, { status }),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ['jobs'] });
      const previous = queryClient.getQueriesData({ queryKey: ['jobs'] });
      queryClient.setQueriesData({ queryKey: ['jobs'] }, (old) =>
        Array.isArray(old)
          ? old.map((job) => (job.id === id ? { ...job, status } : job))
          : old
      );
      return { previous };
    },
    onError: (error, variables, context) => {
      context?.previous?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      toast.error('Could not update job status');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      toast.success('Job status updated');
    },
  });

  // Employees see their own jobs plus jobs their admin opened to everyone
  const visibleJobs = isAdmin
    ? jobs
    : jobs.filter(j => j.assigned_workers?.includes(user?.email) || j.open_to_all);

  const searchFiltered = visibleJobs.filter(j =>
    j.title?.toLowerCase().includes(search.toLowerCase()) ||
    j.client_name?.toLowerCase().includes(search.toLowerCase()) ||
    j.job_number?.toLowerCase().includes(search.toLowerCase())
  );

  const filtered = searchFiltered.filter(j => statusFilter === 'all' || j.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{isAdmin ? 'Jobs' : 'My Jobs'}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {isAdmin ? `${jobs.length} total jobs` : `${visibleJobs.length} job${visibleJobs.length !== 1 ? 's' : ''} assigned to you`}
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => setCreateOpen(true)} className="gap-2">
            <Plus className="h-4 w-4" /> New Job
          </Button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search jobs..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
        </div>
        {view === 'list' && (
          <Tabs value={statusFilter} onValueChange={setStatusFilter}>
            <TabsList className="h-10 overflow-x-auto">
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="new">New</TabsTrigger>
              <TabsTrigger value="in_progress">Active</TabsTrigger>
              <TabsTrigger value="completed">Done</TabsTrigger>
            </TabsList>
          </Tabs>
        )}
        <div className="flex items-center gap-1 rounded-lg border border-border p-1 sm:ml-auto">
          <Button
            variant={view === 'list' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setView('list')}
            className="gap-1.5"
          >
            <List className="h-4 w-4" /> List
          </Button>
          <Button
            variant={view === 'board' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setView('board')}
            className="gap-1.5"
          >
            <LayoutGrid className="h-4 w-4" /> Board
          </Button>
        </div>
      </div>

      {/* Jobs Board */}
      {view === 'board' && (
        searchFiltered.length === 0 && !isLoading ? (
          <div className="text-center py-12 text-muted-foreground">
            <Briefcase className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No jobs found</p>
          </div>
        ) : (
          <JobKanban
            jobs={searchFiltered}
            draggable={isAdmin}
            onSelect={setSelectedJob}
            onStatusChange={(id, status) => statusMutation.mutate({ id, status })}
          />
        )
      )}

      {/* Jobs List */}
      {view === 'list' && (
      <div className="space-y-3">
        {filtered.map(job => (
          <div
            key={job.id}
            onClick={() => setSelectedJob(job)}
            className="bg-card rounded-xl border border-border p-5 hover:shadow-md transition-shadow cursor-pointer"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono text-muted-foreground">{job.job_number}</span>
                  <Badge variant="outline" className={priorityColors[job.priority]}>
                    {job.priority}
                  </Badge>
                  <Badge variant="outline" className={statusColors[job.status]}>
                    {job.status?.replace(/_/g, ' ')}
                  </Badge>
                </div>
                <h3 className="font-semibold mt-1.5">{job.title}</h3>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-muted-foreground">
                  {job.client_name && (
                    <span className="flex items-center gap-1"><Briefcase className="h-3 w-3" />{job.client_name}</span>
                  )}
                  {job.site_address && (
                    <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{job.site_address}</span>
                  )}
                  {job.estimated_hours && (
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{job.estimated_hours}h est.</span>
                  )}
                  {job.assigned_workers?.length > 0 && (
                    <span className="flex items-center gap-1"><Users className="h-3 w-3" />{job.assigned_workers.length} assigned</span>
                  )}
                  {job.open_to_all && (
                    <span className="flex items-center gap-1"><Globe className="h-3 w-3" />Open to all</span>
                  )}
                </div>
              </div>
            </div>
            {job.scope_of_work && (
              <p className="text-sm text-muted-foreground mt-3 line-clamp-2">{job.scope_of_work}</p>
            )}
          </div>
        ))}
        {filtered.length === 0 && !isLoading && (
          <div className="text-center py-12 text-muted-foreground">
            <Briefcase className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No jobs found</p>
            <p className="text-sm mt-1">{isAdmin ? 'Create your first job to get started' : 'No jobs assigned to you yet'}</p>
          </div>
        )}
      </div>
      )}

      <JobDetailModal
        job={selectedJob}
        open={!!selectedJob}
        canAssign={isAdmin}
        onOpenChange={(v) => { if (!v) setSelectedJob(null); }}
      />

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create New Job</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Job Title *</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Fibre Installation – 42 Queen St" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Client</Label>
                <Input value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} placeholder="Client name" />
              </div>
              <div className="space-y-2">
                <Label>Job Type</Label>
                <Select value={form.job_type} onValueChange={(v) => setForm({ ...form, job_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fibre">Fibre</SelectItem>
                    <SelectItem value="cctv">CCTV</SelectItem>
                    <SelectItem value="cabling">Cabling</SelectItem>
                    <SelectItem value="telecom">Telecom</SelectItem>
                    <SelectItem value="maintenance">Maintenance</SelectItem>
                    <SelectItem value="installation">Installation</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Site Address</Label>
              <Input value={form.site_address} onChange={(e) => setForm({ ...form, site_address: e.target.value })} placeholder="Full site address" />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
              <div>
                <Label>Open to everyone</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Any employee can pick this job when clocking in
                </p>
              </div>
              <Switch
                checked={!!form.open_to_all}
                onCheckedChange={(value) => setForm({ ...form, open_to_all: value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Priority</Label>
                <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Est. Hours</Label>
                <Input type="number" value={form.estimated_hours} onChange={(e) => setForm({ ...form, estimated_hours: e.target.value })} placeholder="0" />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Scope of Work</Label>
              <Textarea value={form.scope_of_work} onChange={(e) => setForm({ ...form, scope_of_work: e.target.value })} placeholder="Describe the work..." rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={() => createMutation.mutate(form)} disabled={!form.title || createMutation.isPending}>
              Create Job
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}