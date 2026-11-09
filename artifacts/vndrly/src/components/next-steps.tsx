import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { isForemanPersona } from "@/lib/portal-base";
import { isWorkHubAdmin, ownerForUser } from "@/lib/work-hub-client";
import "./workday-controls.css";

const expiredDocuments: Record<string, string> = {
  coi_expired: "Certificate of insurance",
  wc_expired: "Workers’ compensation insurance",
  gl_expired: "General liability insurance",
  auto_liability_expired: "Auto liability insurance",
};

type NextAction = { title: string; href: string };

export function NextStepLinks({ actions }: { actions: NextAction[] }) {
  return (
    <ul className="space-y-2 text-sm">
      {actions.map(({ title, href }) => (
        <li key={href + title} className="flex flex-wrap items-baseline justify-between gap-x-3">
          <Link className="underline underline-offset-4" href={href}>{title}</Link>
          <Link
            href="/work-hub/askv"
            aria-label={`Ask V for help with ${title}`}
            className="text-muted-foreground hover:underline"
            onClick={() => sessionStorage.setItem(
              "vndrly.askv.prefill",
              `Help me with this Next Steps item: "${title}". Explain where to go and what to do using my current access.`,
            )}
          >
            Ask V
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function read<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: "include" });
  if (!response.ok) throw new Error("Next Steps source unavailable");
  return response.json();
}

export function AccountNextSteps({ surface }: { surface: "dashboard" | "work-hub" }) {
  const { user } = useAuth();
  const owner = ownerForUser(user);
  const identity = [user?.userId, user?.activeMembershipId, owner?.type, owner?.id];
  const fieldEmployee = user?.role === "field_employee" && !user.managedSubcontractor;
  const vendorAdmin = owner?.type === "vendor" && user?.role === "vendor" && isWorkHubAdmin(user);
  const profile = useQuery({
    queryKey: ["next-steps-profile", ...identity],
    queryFn: () => read<{ employeeId: number | null; photoUrl?: string | null; profilePhotoPath?: string | null }>("/api/field/me"),
    enabled: fieldEmployee && surface === "work-hub",
    staleTime: 0,
    retry: false,
  });
  const operations = useQuery({
    queryKey: ["work-hub-home-operations", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
    queryFn: () => read<{ categories: string[] }>("/api/company-operations"),
    enabled: vendorAdmin && surface === "dashboard",
    retry: false,
  });

  const vendorId = owner?.type === "vendor" ? owner.id : null;
  const relationships = useQuery({
    queryKey: ["next-steps-partner-relationships", ...identity],
    queryFn: () => read<{ items: { partnerName: string; status: string; lastStatusReason: string | null }[] }>(
      `/api/vendors/${vendorId}/partner-relationships`,
    ),
    enabled: vendorAdmin && surface === "dashboard",
    retry: false,
  });
  const compliance: NextAction[] = [];
  if (vendorAdmin && surface === "dashboard") {
    for (const item of relationships.data?.items ?? []) {
      const document = expiredDocuments[item.lastStatusReason ?? ""];
      if (item.status === "auto_unapproved" && document) {
        compliance.push({
          title: `${item.partnerName} approval: ${document} expired`,
          href: `/vendors/${vendorId}#partner-approvals`,
        });
      }
    }
  }

  const setup: NextAction[] = [];
  if (surface === "dashboard" && vendorAdmin && operations.data?.categories.includes("gate")) {
    setup.push(
      { title: "Add employees", href: "/field-employees" },
      { title: "Set up gate sites", href: "/gate-locations" },
      { title: "Create shifts", href: "/work-hub/calendar" },
      { title: "Assign employees to shifts", href: "/work-hub/coverage" },
    );
  }
  if (fieldEmployee && profile.data?.employeeId) {
    const portal = isForemanPersona(user) ? "/foreman" : "/field";
    if (!profile.data.photoUrl && !profile.data.profilePhotoPath) {
      setup.push({ title: "Add a profile photo", href: `${portal}/profile/edit` });
    }
    setup.push({ title: "Add or update your certifications", href: `${portal}/compliance` });
  }

  if (!setup.length && !compliance.length) return null;

  const content = (
    <div className="space-y-3">
      {!!setup.length && <section>
        <h3 className="mb-1 text-sm font-semibold">Recommended setup</h3>
        <NextStepLinks actions={setup} />
      </section>}
      {!!compliance.length && <section>
        <h3 className="mb-1 text-sm font-semibold">Partner compliance</h3>
        <NextStepLinks actions={compliance} />
      </section>}
    </div>
  );
  return surface === "dashboard" ? content : (
    <section className="work-hub-next-steps" aria-label="Next Steps">
      <CardHeader><CardTitle className="!text-inherit">Next Steps</CardTitle></CardHeader>
      <CardContent>{content}</CardContent>
    </section>
  );
}
