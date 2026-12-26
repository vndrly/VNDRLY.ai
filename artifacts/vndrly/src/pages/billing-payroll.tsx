import { WorkHubFullscreenProvider } from "@/components/work-hub/sitecom-fullscreen";
import { WorkHubFinance, BillingReportCards, BillingOptionalPort } from "@/components/work-hub/finance";
import { WorkHubSurface } from "@/components/work-hub/chrome";
export default function BillingPayrollPage({ page }: { page: "billing" | "payroll" }) {
  const content = <WorkHubSurface legacyTheme={page !== "payroll"}>{page === "billing" ? <div style={{ display: "grid", gap: 12, padding: 12, minWidth: 0 }} ref={node => {
    if (!node) return;
    const apply = () => {
      node.parentElement?.style.setProperty("padding", "0", "important");
      node.parentElement?.style.setProperty("margin", "0", "important");
      const set = (selector: string, values: Record<string, string>) => node.querySelectorAll<HTMLElement>(selector).forEach(element => Object.entries(values).forEach(([name, value]) => element.style.setProperty(name, value, "important")));
      set('.billing-payroll-page', { margin: "0", padding: "0", display: "grid", gap: "12px" });
      set('[data-slot="card"], [data-card-layout]', { margin: "0", "min-width": "0", gap: "0" });
      set('[data-slot="card-header"]', { padding: "10px 10px 0", margin: "0", gap: "0" });
      set('[data-slot="card-content"]', { padding: "12px 10px 10px", margin: "0", display: "grid", gap: "12px" });
      set('[data-slot="card-title"]', { margin: "0" });
      set('[data-slot="card-description"]', { margin: "12px 0 0" });
      set('.import-export-page, [data-slot="card-content"] > .flex, [data-slot="card-content"] > .grid', { gap: "12px" });
      set('.import-export-tools', { margin: "0", display: "grid", gap: "12px" });
      set('.import-export-billing-card', { padding: "10px", display: "grid", gap: "12px" });
      set('.import-export-card-section', { margin: "0", padding: "0", display: "grid", gap: "12px" });
      set('.import-export-card-section > p, .import-export-card-section > h2, .import-export-file-picker', { margin: "0" });
      set('.import-export-card-section > button', { width: "fit-content", "justify-self": "start" });
      set('.billing-payroll-page [data-invoice-list-card]', { padding: "12px", gap: "12px", margin: "0" });
      set('.billing-payroll-page [data-invoice-list-card] [data-slot="card-header"], .billing-payroll-page [data-invoice-list-card] [data-slot="card-content"]', { padding: "0", margin: "0" });
      set('.billing-payroll-page [data-invoice-list-card] [data-slot="card-content"] > *', { "margin-top": "0", "margin-bottom": "0" });
      set('[data-slot="card"]', { display: "grid", padding: "12px", gap: "12px", margin: "0" });
      set('[data-slot="card-header"]', { display: "grid", padding: "0", margin: "0", gap: "12px" });
      set('[data-slot="card-title"], [data-slot="card-description"], [data-slot="card-header"] > p', { margin: "0" });
      set('[data-slot="card-content"]', { padding: "0", margin: "0", display: "grid", gap: "12px" });
      set('[data-slot="card-content"] > *', { "margin-top": "0", "margin-bottom": "0" });
      set('[data-invoice-list-card] > [data-slot="card-header"]', { display: "flex", position: "relative", height: "22px", "min-height": "22px", "align-items": "flex-start" });
      set('[data-invoice-list-card] > [data-slot="card-header"] > .sitecom-mini-button', { position: "absolute", top: "0", right: "0" });
      set('.import-export-billing-card', { padding: "12px", gap: "12px" });
      set('.import-export-card-section', { padding: "0", margin: "0", display: "grid", gap: "12px" });
      set('.import-export-card-section > h2, .import-export-card-section > p', { margin: "0" });
      // Match the visible text edges, rather than adding font leading to the requested gap.
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      const textEdge = (element: Element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let text: Node | null;
        while ((text = walker.nextNode())) {
          if (!text.textContent?.trim() || text.parentElement?.closest("svg")) continue;
          const range = document.createRange();
          range.selectNodeContents(text);
          const rect = range.getClientRects()[0];
          if (!rect || !context || !text.parentElement) continue;
          const style = getComputedStyle(text.parentElement);
          context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const metrics = context.measureText(text.textContent.trim());
          const baseline = rect.top + metrics.fontBoundingBoxAscent;
          return { top: baseline - metrics.actualBoundingBoxAscent, bottom: baseline + metrics.actualBoundingBoxDescent };
        }
        return null;
      };
      const align = (title: Element | null, content: Element | null, target: HTMLElement | null) => {
        if (!title || !content || !target) return;
        const heading = textEdge(title);
        const body = textEdge(content);
        if (!heading || !body) return;
        target.style.setProperty("margin-top", `${12 - (body.top - heading.bottom)}px`, "important");
      };
      node.querySelectorAll<HTMLElement>('[data-slot="card"]').forEach(card => {
        const title = card.querySelector('[data-slot="card-title"]');
        const description = card.querySelector('[data-slot="card-description"]');
        if (description) align(title, description, description as HTMLElement);
        else if (card.hasAttribute("data-invoice-list-card")) align(title, card.querySelector('.invoice-filter > span'), card.querySelector('[data-slot="card-content"]'));
        else if (card.querySelector('.finance-optional-port')) align(title, card.querySelector('.finance-optional-port > p'), card.querySelector('[data-slot="card-content"]'));
      });
      node.querySelectorAll<HTMLElement>('.import-export-card-section').forEach(section => align(section.querySelector('h2'), section.querySelector('p'), section.querySelector('p')));
      const statusField = node.querySelector<HTMLElement>('[data-testid="select-invoice-status"]');
      const periodRow = node.querySelector<HTMLElement>('.invoice-filter-period')?.parentElement;
      const periodLabel = periodRow?.querySelector(':scope > span');
      if (statusField && periodRow && periodLabel) {
        periodRow.style.setProperty("margin-top", "0", "important");
        const labelEdge = textEdge(periodLabel);
        if (labelEdge) periodRow.style.setProperty("margin-top", `${12 - (labelEdge.top - statusField.getBoundingClientRect().bottom)}px`, "important");
      }

      const invoiceTable = node.querySelector<HTMLTableElement>('[data-invoice-list-card] table');
      const tableWrap = invoiceTable?.parentElement;
      const firstColumn = invoiceTable?.querySelector('th');
      const dateField = node.querySelector<HTMLElement>('[data-testid="input-period-start"]');
      if (invoiceTable && tableWrap && firstColumn && dateField) {
        invoiceTable.querySelectorAll('th').forEach(cell => cell.style.setProperty("padding-top", "0", "important"));
        tableWrap.style.setProperty("margin-top", "0", "important");
        const columnEdge = textEdge(firstColumn);
        if (columnEdge) tableWrap.style.setProperty("margin-top", `${12 - (columnEdge.top - dateField.getBoundingClientRect().bottom)}px`, "important");
      }
    };
    apply();
    void document.fonts.ready.then(() => { if (node.isConnected) apply(); });
    window.addEventListener("resize", apply);
    const observeOptions: MutationObserverInit = { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] };
    const observer = new MutationObserver(() => {
      observer.disconnect();
      apply();
      observer.observe(node, observeOptions);
    });
    observer.observe(node, observeOptions);
    return () => { observer.disconnect(); window.removeEventListener("resize", apply); };
  }}><WorkHubFinance page="billing" /><BillingReportCards /><BillingOptionalPort /></div> : <WorkHubFinance page="payroll" />}</WorkHubSurface>;
  return page === "payroll" ? <WorkHubFullscreenProvider>{content}</WorkHubFullscreenProvider> : content;
}
