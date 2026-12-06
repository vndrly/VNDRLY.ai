import type { AssistantMessage } from "@/hooks/use-assistant";

export async function createAskVTranscriptPdf(messages: Pick<AssistantMessage, "role" | "content">[], userName: string) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const margin = 16, width = pdf.internal.pageSize.getWidth() - margin * 2;
  const bottom = pdf.internal.pageSize.getHeight() - margin;
  let y = 20;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(16); pdf.text("Consult V", margin, y);
  y += 8; pdf.setFont("helvetica", "normal"); pdf.setFontSize(9);
  pdf.text(`VNDRLY.ai | ${new Date().toLocaleString()}`, margin, y); y += 12;
  const line = (text: string, height: number) => {
    if (y + height > bottom) { pdf.addPage(); y = margin; }
    pdf.text(text, margin, y); y += height;
  };
  for (const message of messages) {
    if (!message.content.trim()) continue;
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(11);
    for (const label of pdf.splitTextToSize(message.role === "user" ? userName : "V", width)) line(label, 6);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
    for (const text of pdf.splitTextToSize(message.content, width)) line(text, 5);
    y += 6;
  }
  return pdf;
}

export async function downloadAskVTranscriptPdf(messages: Pick<AssistantMessage, "role" | "content">[], userName: string) {
  const pdf = await createAskVTranscriptPdf(messages, userName);
  pdf.save(`Ask-V-${new Date().toISOString().replace(/[:.]/g, "-")}.pdf`);
}
