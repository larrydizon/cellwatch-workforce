import React, { useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

export default function VoiceInputButton({ onTranscript, disabled = false }) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  const toggle = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const speechWindow = /** @type {any} */ (window);
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      toast.error('Voice dictation is not supported by this browser');
      return;
    }

    const recognition = new Recognition();
    recognition.lang = navigator.language || 'en-NZ';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = event => {
      const text = event.results?.[0]?.[0]?.transcript || '';
      if (text) onTranscript(text);
    };
    recognition.onerror = () => toast.error('Voice dictation could not hear you');
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  return (
    <Button
      type="button"
      size="icon"
      variant={listening ? 'destructive' : 'outline'}
      className="h-11 w-11 shrink-0"
      onClick={toggle}
      disabled={disabled}
      title={listening ? 'Stop dictation' : 'Dictate'}
    >
      {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
      <span className="sr-only">{listening ? 'Stop dictation' : 'Start dictation'}</span>
    </Button>
  );
}
