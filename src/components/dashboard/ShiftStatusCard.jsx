import React from 'react';
import { Link } from 'react-router-dom';
import moment from 'moment';
import { LogIn, LogOut, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Always-visible answer to "am I on the clock?" — shown first on the dashboard.
export default function ShiftStatusCard({ entry }) {
  const clockedIn = !!entry;

  return (
    <div className={`rounded-lg border p-5 flex flex-col sm:flex-row sm:items-center gap-4 ${clockedIn ? 'bg-success/5 border-success/20' : 'bg-muted/50 border-border'}`}>
      <div className={`h-12 w-12 rounded-full flex items-center justify-center flex-shrink-0 ${clockedIn ? 'bg-success/10' : 'bg-muted'}`}>
        {clockedIn ? <LogIn className="h-6 w-6 text-success" /> : <LogOut className="h-6 w-6 text-muted-foreground" />}
      </div>
      <div className="flex-1 min-w-0">
        {clockedIn ? (
          <>
            <p className="font-semibold text-success">You're clocked in</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              Since {moment(entry.clock_in).format('h:mm A')}
              {entry.job_title ? ` · ${entry.job_title}` : ''}
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold">Not clocked in</p>
            <p className="text-sm text-muted-foreground mt-0.5">Pick today's job and clock in to start your shift</p>
          </>
        )}
      </div>
      <div className="flex items-center gap-3">
        {clockedIn && (
          <span className="hidden sm:flex items-center gap-1.5">
            <span className="pulse-dot bg-success" />
            <span className="text-xs font-medium text-success">Active</span>
          </span>
        )}
        <Button asChild variant={clockedIn ? 'outline' : 'default'} className="gap-2">
          <Link to="/time-clock">
            {clockedIn ? 'Open time clock' : 'Clock in'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>
    </div>
  );
}