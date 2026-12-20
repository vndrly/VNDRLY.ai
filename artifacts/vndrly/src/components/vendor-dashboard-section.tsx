import { Component, Suspense, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader } from "./ui/card";
import { CardHeading } from "./ui/card-heading";
import { Skeleton } from "./ui/skeleton";
import { SiteComMiniButton } from "./sitecom-mini-button";

/** Keep each dashboard card visible while its module loads, and isolate failures. */
export default class VendorDashboardSection extends Component<{
  title: string; icon: ReactNode; minHeight?: number | string; children: ReactNode;
}, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  shell(failed = false) {
    return <Card className="vendor-dashboard-loading-card" style={{ minHeight: this.props.minHeight }} aria-busy={!failed}>
      <CardHeader><CardHeading icon={this.props.icon}>{this.props.title}</CardHeading>
        {failed && <SiteComMiniButton icon={<RefreshCw aria-hidden="true" />} aria-label="Reload dashboard" title="Reload dashboard" onClick={() => window.location.reload()} />}
      </CardHeader>
      <CardContent>{failed ? <p role="alert">Unable to load this card. Reload to try again.</p> : <Skeleton className="h-20 w-full" />}</CardContent>
    </Card>;
  }
  render() {
    return this.state.failed ? this.shell(true) : <Suspense fallback={this.shell()}>{this.props.children}</Suspense>;
  }
}
