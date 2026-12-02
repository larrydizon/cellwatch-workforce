import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Screens the app opens straight into — no back affordance there.
const ROOT_PATHS = ['/', '/dashboard', '/admin-overview', '/login', '/register'];

export default function PageHeader({ title, subtitle, action = undefined, className = "" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const showBack = !['/', '/dashboard', '/admin-overview'].includes(location.pathname);

  const goBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/dashboard');
    }
  };

  return (
    <div className={cn('flex items-start justify-between gap-3', className)}>
      <div className="flex items-start gap-2 min-w-0">
        {showBack && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Go back"
            onClick={goBack}
            className="-ml-2 shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}