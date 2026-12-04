import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import Forms from '@/pages/Forms';
import MyForms from '@/pages/MyForms';

export default function FormsHub() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());
  const isAdmin = ['admin', 'operations_manager', 'supervisor'].includes(user?.role);
  const requested = new URLSearchParams(window.location.search).get('tab');
  const [section, setSection] = useState(requested === 'my' ? 'my' : 'manage');

  if (!isAdmin) return <MyForms />;

  const changeSection = value => {
    setSection(value);
    const suffix = value === 'my' ? '?tab=my' : '';
    window.history.replaceState(null, '', `/forms${suffix}`);
  };

  return (
    <div className="space-y-5">
      <Tabs value={section} onValueChange={changeSection}>
        <TabsList>
          <TabsTrigger value="manage">Manage Forms</TabsTrigger>
          <TabsTrigger value="my">My Forms</TabsTrigger>
        </TabsList>
      </Tabs>
      {section === 'manage' ? <Forms /> : <MyForms />}
    </div>
  );
}
