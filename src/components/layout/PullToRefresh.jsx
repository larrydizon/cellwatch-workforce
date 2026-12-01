import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, ArrowDown } from 'lucide-react';
import { cn } from '@/lib/utils';

const THRESHOLD = 70;
const MAX_PULL = 110;

/**
 * Native-style pull to refresh for the app shell. Only engages when the page is
 * already scrolled to the very top, so normal scrolling is untouched.
 */
export default function PullToRefresh({ children }) {
  const queryClient = useQueryClient();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef(0);
  const tracking = useRef(false);

  const onTouchStart = (event) => {
    if (refreshing || window.scrollY > 0) {
      tracking.current = false;
      return;
    }
    startY.current = event.touches[0].clientY;
    tracking.current = true;
  };

  const onTouchMove = (event) => {
    if (!tracking.current) return;
    const delta = event.touches[0].clientY - startY.current;
    if (delta <= 0 || window.scrollY > 0) {
      setPull(0);
      return;
    }
    setPull(Math.min(delta * 0.5, MAX_PULL));
  };

  const onTouchEnd = async () => {
    if (!tracking.current) return;
    tracking.current = false;
    if (pull < THRESHOLD) {
      setPull(0);
      return;
    }
    setRefreshing(true);
    setPull(THRESHOLD);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setRefreshing(false);
      setPull(0);
    }
  };

  const visible = pull > 0 || refreshing;

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={() => {
        tracking.current = false;
        setPull(0);
      }}
    >
      <div
        className={cn(
          'pointer-events-none fixed inset-x-0 top-16 z-20 flex justify-center transition-opacity md:hidden',
          visible ? 'opacity-100' : 'opacity-0'
        )}
        style={{ transform: `translateY(${Math.max(0, pull - 40)}px)` }}
      >
        <div className="h-10 w-10 rounded-full bg-card border border-border shadow-md flex items-center justify-center">
          {refreshing ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : (
            <ArrowDown
              className={cn(
                'h-4 w-4 text-muted-foreground transition-transform',
                pull >= THRESHOLD && 'rotate-180 text-primary'
              )}
            />
          )}
        </div>
      </div>
      <div
        style={{
          transform: pull > 0 ? `translateY(${Math.min(pull, MAX_PULL) * 0.25}px)` : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}