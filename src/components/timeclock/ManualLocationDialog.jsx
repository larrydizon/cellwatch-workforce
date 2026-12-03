import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Search, MapPin, Loader2, CheckCircle2 } from 'lucide-react';
import { readApiError } from '@/lib/apiError';

// Shown only when the workspace enforces GPS and the device could not provide a
// position. The employee must enter where they are before the shift can start.
export default function ManualLocationDialog({ open, onOpenChange, onConfirm }) {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState([]);
  const [selected, setSelected] = useState(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const search = async () => {
    const address = query.trim();
    if (address.length < 5) {
      setError('Enter a street address, town or place');
      return;
    }
    setSearching(true);
    setError('');
    setSelected(null);
    try {
      const response = await base44.functions.invoke('locationCommand', { action: 'geocode', address });
      const found = response?.data?.matches || [];
      setMatches(found);
      if (!found.length) setError('No match found. Add the town or postcode and search again.');
    } catch (e) {
      setMatches([]);
      setError(readApiError(e, 'Could not look up this address. Please try again.'));
    }
    setSearching(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" /> Enter your location
          </DialogTitle>
          <DialogDescription>
            This workspace records a location on every clock-in. Your device could not share one, so type where you
            are. Turning on device location is the quicker option next time.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="manual-location">Where are you working?</Label>
            <div className="flex gap-2">
              <Input
                id="manual-location"
                value={query}
                placeholder="Street address, town or site name"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    search();
                  }
                }}
              />
              <Button type="button" variant="outline" className="gap-1.5" onClick={search} disabled={searching}>
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Find
              </Button>
            </div>
          </div>

          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

          {matches.length > 0 && (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {matches.map((match) => {
                const active = selected?.label === match.label;
                return (
                  <button
                    key={`${match.lat},${match.lng},${match.label}`}
                    type="button"
                    onClick={() => setSelected(match)}
                    className={`w-full text-left rounded-lg border px-3 py-2 text-sm transition-colors ${active ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent'}`}
                  >
                    <span className="flex items-start gap-2">
                      {active
                        ? <CheckCircle2 className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
                        : <MapPin className="h-4 w-4 text-muted-foreground flex-shrink-0 mt-0.5" />}
                      <span>{match.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!selected}
            onClick={() => onConfirm({ lat: selected.lat, lng: selected.lng, label: selected.label })}
          >
            Use this location
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}