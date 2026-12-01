import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function ArrivalAddressPicker({ address, onAddressChange, confirmedAddress }) {
  return (
    <div className="space-y-2">
      <Label>Job site address
        <Input value={address} onChange={event => onAddressChange(event.target.value)}
          placeholder="Street number, street, town, country" />
      </Label>
      {confirmedAddress
        ? <p className="text-xs text-success">Confirmed: {confirmedAddress}</p>
        : <p className="text-xs text-muted-foreground">Address lookup must be connected before a new site address can be saved.</p>}
    </div>
  );
}
