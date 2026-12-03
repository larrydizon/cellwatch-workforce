import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { applyAppearance, getAppearancePreference, setAppearancePreference } from '@/lib/branding';

const options = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export default function ThemeSwitcher({ defaultAppearance = 'dark' }) {
  const [appearance, setAppearance] = useState(() => getAppearancePreference(defaultAppearance));
  const selected = options.find(option => option.value === appearance) || options[1];
  const Icon = selected.icon;

  useEffect(() => {
    setAppearance(getAppearancePreference(defaultAppearance));
  }, [defaultAppearance]);

  const choose = value => {
    setAppearance(value);
    setAppearancePreference(value);
    applyAppearance(value);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-9 w-9" title={`Theme: ${selected.label}`}>
          <Icon className="h-4 w-4 text-muted-foreground" />
          <span className="sr-only">Change theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {options.map(option => (
          <DropdownMenuItem key={option.value} onClick={() => choose(option.value)}>
            <option.icon className="mr-2 h-4 w-4" />
            {option.label}
            {appearance === option.value && <span className="ml-auto text-primary">✓</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
