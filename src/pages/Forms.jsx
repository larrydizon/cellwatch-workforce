import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useOutletContext } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Plus, ClipboardList, Settings, Eye, Trash2, ToggleLeft, ToggleRight, Send, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import FormBuilderModal from '@/components/forms/FormBuilderModal';
import FormSubmissionsModal from '@/components/forms/FormSubmissionsModal';
import AssignFormModal from '@/components/forms/AssignFormModal';
import FormListItem from '@/components/forms/FormListItem';
import ViewToggle from '@/components/common/ViewToggle';
import { typeLabels, typeColors } from '@/lib/formTypes';
import { TIMING_OPTIONS, TIMING_LABELS, formTiming } from '@/lib/formTiming';
import { readAll } from '@/lib/readAll';

export default function Forms() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());
  const isAdmin = ['admin', 'operations_manager', 'supervisor'].includes(user?.role);
  const queryClient = useQueryClient();
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingForm, setEditingForm] = useState(null);
  const [viewingSubmissions, setViewingSubmissions] = useState(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [view, setView] = useState('grid');
  const [term, setTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const { data: forms = [], isLoading } = useQuery({
    queryKey: ['form-templates'],
    queryFn: () => base44.entities.FormTemplate.list('-created_date', 100),
  });

  // Forms handed to an employee that nobody has completed yet
  const { data: pendingAssignments = [] } = useQuery({
    queryKey: ['form-assignments', 'pending'],
    queryFn: () => readAll(base44.entities.FormAssignment, { status: { $in: ['pending', 'overdue'] } }),
  });

  const pendingByForm = useMemo(() => {
    const counts = {};
    pendingAssignments.forEach((assignment) => {
      counts[assignment.form_template_id] = (counts[assignment.form_template_id] || 0) + 1;
    });
    return counts;
  }, [pendingAssignments]);

  const deleteMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => base44.entities.FormTemplate.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['form-templates'] });
      toast.success('Form deleted');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: /** @param {any} input */ ({ id, is_active }) => base44.entities.FormTemplate.update(id, { is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['form-templates'] }),
  });

  const setTimingMutation = useMutation({
    mutationFn: /** @param {any} input */ ({ id, timing }) =>
      base44.entities.FormTemplate.update(id, {
        required_timing: timing,
        require_before_clockin: timing === 'before_clockin',
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['form-templates'] }),
  });

  const visibleForms = useMemo(() => {
    const query = term.trim().toLowerCase();
    return forms.filter((form) => {
      if (query && !`${form.title || ''} ${form.description || ''}`.toLowerCase().includes(query)) return false;
      if (typeFilter !== 'all' && form.form_type !== typeFilter) return false;
      if (statusFilter === 'active' && !form.is_active) return false;
      if (statusFilter === 'inactive' && form.is_active) return false;
      return true;
    });
  }, [forms, term, typeFilter, statusFilter]);

  const handleEdit = (form) => {
    setEditingForm(form);
    setBuilderOpen(true);
  };

  const handleNew = () => {
    setEditingForm(null);
    setBuilderOpen(true);
  };

  if (!isAdmin) {
    return (
      <div className="text-center py-20 text-muted-foreground">
        <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-30" />
        <p>Forms management is for admins only.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Forms</h1>
          <p className="text-sm text-muted-foreground mt-1">Build and manage prestart, H&S and other forms</p>
        </div>
        <div className="flex items-center gap-2">
          <ViewToggle view={view} onChange={setView} />
          <Button onClick={() => setAssignOpen(true)} variant="outline" className="gap-2">
            <Send className="h-4 w-4" /> Assign Form
          </Button>
          <Button onClick={handleNew} className="gap-2">
            <Plus className="h-4 w-4" /> New Form
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9 h-9"
            placeholder="Search forms by name or description"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
          />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="h-9 sm:w-44"><SelectValue placeholder="All types" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {Object.entries(typeLabels).map(([key, label]) => (
              <SelectItem key={key} value={key}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-9 sm:w-40"><SelectValue placeholder="Any status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            <SelectItem value="active">Active only</SelectItem>
            <SelectItem value="inactive">Inactive only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-card rounded-xl border border-border p-5 animate-pulse h-40" />
          ))}
        </div>
      ) : forms.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground bg-card rounded-xl border border-border">
          <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-30" />
          <p className="font-medium">No forms yet</p>
          <p className="text-sm mt-1">Create your first form to get started</p>
          <Button onClick={handleNew} className="mt-4 gap-2">
            <Plus className="h-4 w-4" /> New Form
          </Button>
        </div>
      ) : visibleForms.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground bg-card rounded-xl border border-border">
          <Search className="h-12 w-12 mx-auto mb-4 opacity-30" />
          <p className="font-medium">No forms match your search</p>
          <p className="text-sm mt-1">Try a different name, type or status</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => { setTerm(''); setTypeFilter('all'); setStatusFilter('all'); }}
          >
            Clear filters
          </Button>
        </div>
      ) : view === 'grid' ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleForms.map((form) => (
            <div key={form.id} className="bg-card rounded-xl border border-border p-5 space-y-4 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">{form.title}</p>
                  {form.description && (
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{form.description}</p>
                  )}
                </div>
                <Badge variant="outline" className={typeColors[form.form_type] || typeColors.other}>
                  {typeLabels[form.form_type] || 'Other'}
                </Badge>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-muted-foreground">
                  {form.questions?.length || 0} questions
                </span>
                <span className="text-muted-foreground">·</span>
                <span className={`text-xs font-medium ${form.is_active ? 'text-success' : 'text-muted-foreground'}`}>
                  {form.is_active ? 'Active' : 'Inactive'}
                </span>
                {formTiming(form) !== 'none' && (
                  <>
                    <span className="text-muted-foreground">·</span>
                    <span className="text-xs font-medium text-amber-600">{TIMING_LABELS[formTiming(form)]}</span>
                  </>
                )}
                {pendingByForm[form.id] > 0 && (
                  <>
                    <span className="text-muted-foreground">·</span>
                    <span className="text-xs font-medium text-warning">{pendingByForm[form.id]} pending</span>
                  </>
                )}
              </div>

              {/* Toggles */}
              <div className="space-y-2 pt-1 border-t border-border">
                <button
                  onClick={() => toggleActiveMutation.mutate({ id: form.id, is_active: !form.is_active })}
                  className="flex items-center justify-between w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <span>Form active</span>
                  {form.is_active
                    ? <ToggleRight className="h-5 w-5 text-success" />
                    : <ToggleLeft className="h-5 w-5" />}
                </button>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">Required</span>
                  <Select
                    value={formTiming(form)}
                    onValueChange={(value) => setTimingMutation.mutate({ id: form.id, timing: value })}
                  >
                    <SelectTrigger className="h-8 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIMING_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-1">
                <Button size="sm" variant="outline" className="flex-1 gap-1.5" onClick={() => handleEdit(form)}>
                  <Settings className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button size="sm" variant="outline" className="flex-1 gap-1.5" onClick={() => setViewingSubmissions(form)}>
                  <Eye className="h-3.5 w-3.5" /> Responses
                </Button>
                <Button
                  size="sm" variant="ghost"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 px-2"
                  onClick={() => { if (confirm('Delete this form?')) deleteMutation.mutate(form.id); }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleForms.map((form) => (
            <FormListItem
              key={form.id}
              form={form}
              pendingCount={pendingByForm[form.id] || 0}
              onEdit={handleEdit}
              onResponses={setViewingSubmissions}
              onDelete={(f) => { if (confirm('Delete this form?')) deleteMutation.mutate(f.id); }}
              onToggleActive={(f) => toggleActiveMutation.mutate({ id: f.id, is_active: !f.is_active })}
              onTimingChange={(f, timing) => setTimingMutation.mutate({ id: f.id, timing })}
            />
          ))}
        </div>
      )}

      <FormBuilderModal
        open={builderOpen}
        onOpenChange={(v) => { setBuilderOpen(v); if (!v) setEditingForm(null); }}
        editingForm={editingForm}
      />

      <AssignFormModal open={assignOpen} onOpenChange={setAssignOpen} user={user} />

      {viewingSubmissions && (
        <FormSubmissionsModal
          form={viewingSubmissions}
          open={!!viewingSubmissions}
          onOpenChange={(v) => { if (!v) setViewingSubmissions(null); }}
        />
      )}
    </div>
  );
}