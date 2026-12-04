import React from 'react';
import { LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { MODULES, isModuleEntitled } from '@/lib/modules';

export default function ModuleUnavailable({ moduleKey, org, isAdmin }) {
  const module = MODULES.find(item => item.key === moduleKey);
  const entitled = isModuleEntitled(org?.plan || 'free', moduleKey);
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-20 text-center">
      <div className="mb-4 rounded-full bg-muted p-4"><LockKeyhole className="h-7 w-7 text-muted-foreground" /></div>
      <h1 className="text-xl font-semibold">{module?.name || 'Module'} is unavailable</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {entitled
          ? 'A company administrator has turned this module off.'
          : `This module requires the ${module?.minimumPlan || 'higher'} plan or above.`}
      </p>
      {isAdmin && (
        <Button asChild className="mt-5">
          <Link to="/billing">{entitled ? 'Manage modules' : 'View plans'}</Link>
        </Button>
      )}
    </div>
  );
}
