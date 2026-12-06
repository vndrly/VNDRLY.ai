import { describe, expect, it } from 'vitest';
import { createAskVTranscriptPdf } from './askv-transcript-pdf';
describe('Consult V PDF export',()=>{
  it('creates a real paginated PDF containing the whole displayed conversation',async()=>{
    const pdf=await createAskVTranscriptPdf([
      {role:'user',content:'Explain Gate A'},
      {role:'assistant',content:Array.from({length:160},(_,index)=>`Gate observation ${index}: synthetic explanation retained in the exported conversation.`).join('\n')},
    ],'Synthetic user');
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    const bytes=pdf.output();
    expect(bytes.startsWith('%PDF-')).toBe(true);
    expect(bytes).toContain('Consult V');
    expect(bytes).toContain('Explain Gate A');
    expect(bytes).toContain('Gate observation 159');
  });
});
