import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';

export default function DeleteAccountSection({ user, isOwner }) {
  const [open, setOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [deleting, setDeleting] = useState(false);
  const email = user?.email || '';
  const confirmed = !!email && confirmEmail.trim().toLowerCase() === email.toLowerCase();

  const handleDelete = async () => {
    if (!confirmed) return;
    setDeleting(true);
    try {
      await base44.functions.invoke('accountCommand', { action: 'delete' });
      toast.success('Your account has been deleted');
      await base44.auth.logout();
    } catch (error) {
      toast.error(
        error?.response?.data?.error || error?.message || 'Could not delete your account'
      );
      setDeleting(false);
    }
  };

  if (isOwner) {
    return (
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Delete my account</h2>
        <p className="text-sm text-muted-foreground mt-1">
          You own this workspace, so your account cannot be deleted here. Transfer ownership to
          another admin first, then come back to remove your account.
        </p>
        <Button asChild variant="outline" className="mt-3">
          <Link to="/company-profile">Go to Company Profile</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
      <h2 className="font-semibold text-destructive">Delete my account</h2>
      <p className="text-sm text-muted-foreground mt-1">
        Permanently removes your sign-in, your profile and your certificates. Past timesheets, forms
        and reports stay with the company for its records.
      </p>
      <Button variant="destructive" className="mt-3 gap-2" onClick={() => setOpen(true)}>
        <Trash2 className="h-4 w-4" /> Delete my account
      </Button>

      <AlertDialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setConfirmEmail(''); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. You will be signed out immediately and lose access to this
              workspace. Your company keeps the timesheets, forms and reports you already submitted.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <Label htmlFor="confirm-email">
              Type <span className="font-semibold text-foreground">{email}</span> to confirm
            </Label>
            <Input
              id="confirm-email"
              value={confirmEmail}
              onChange={(event) => setConfirmEmail(event.target.value)}
              placeholder={email}
              autoComplete="off"
              autoCapitalize="none"
            />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={!confirmed || deleting}
              onClick={handleDelete}
            >
              {deleting ? 'Deleting…' : 'Delete my account'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}