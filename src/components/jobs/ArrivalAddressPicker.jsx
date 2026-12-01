import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

export default function ArrivalAddressPicker({ jobId, address, onAddressChange, selected, onSelect }) {
  const [matches, setMatches] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const find = async () => {
    setBusy(true); setError(''); setMatches([]); onSelect(null);
    try {
      const response = await base44.functions.invoke('geocodeJobAddress', { job_id:jobId, address });
      const data = response.data;
      if (data?.error) throw new Error(data.error);
      const results = data?.matches || [];
      setMatches(results);
      if (!results.length) setError('No address found. Include the street number, town and country, then try again.');
    } catch (failure) { setError(failure?.response?.data?.error || failure.message || 'Address lookup failed. Please try again.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-2">
    <Label>Job site address<Input value={address} disabled={busy} onChange={event => {
      setMatches([]); setError(''); onAddressChange(event.target.value);
    }} placeholder="Street number, street, town, country" /></Label>
    <Button variant="outline" type="button" disabled={busy || address.trim().length < 8} onClick={find}>
      {busy ? 'Finding address…' : 'Find address'}
    </Button>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    {matches.length > 0 && <div className="space-y-1">
      <p className="text-xs text-muted-foreground">Choose the correct address:</p>
      {matches.map((match,index) => <Button key={index} type="button" variant="outline" className="w-full h-auto whitespace-normal text-left justify-start"
        onClick={() => { onSelect(match); setMatches([]); }}>{match.label}</Button>)}
    </div>}
    {selected && <p className="text-xs text-success">Confirmed: {selected.label}
      {' · '}<a className="underline" target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/?mlat=${selected.lat}&mlon=${selected.lng}#map=18/${selected.lat}/${selected.lng}`}>Check map</a>
    </p>}
    <p className="text-xs text-muted-foreground">Address search: Photon / <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">© OpenStreetMap contributors</a></p>
  </div>;
}
