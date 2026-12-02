import React from 'react';
import { Button } from '@/components/ui/button';
import { Download, Printer } from 'lucide-react';
import { createFormPdf } from '@/lib/formPdf';
import { toast } from 'sonner';

export default function FormExportButtons({ submission }) {
  const exportForm = (print = false) => {
    try {
      const doc = createFormPdf(submission);
      const filename = ('form-' + (submission.form_title || 'response') + '-' + (submission.id || '')).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 140) + '.pdf';
      if (!print) {doc.save(filename); return;}
      doc.autoPrint();
      const url = URL.createObjectURL(doc.output('blob'));
      const tab = window.open(url, '_blank');
      if (!tab) {doc.save(filename);toast.info('Pop-up blocked. Open the downloaded PDF to print.');}
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch {toast.error('The form could not be exported. Please try again.');}
  };
  return <div className="flex flex-wrap gap-2 mt-3">
    <Button size="sm" variant="outline" onClick={() => exportForm(false)}><Download className="h-4 w-4 mr-1" />Save PDF</Button>
    <Button size="sm" variant="outline" onClick={() => exportForm(true)}><Printer className="h-4 w-4 mr-1" />Print</Button>
  </div>;
}
