import {
  db,
  demoWorkspacesTable,
  demoWorkspaceSessionsTable,
  usersTable,
  type DemoAudience,
} from "@workspace/db";
import { and, desc, eq, isNull, type AnyColumn } from "drizzle-orm";

export interface DemoScope {
  workspaceId: string;
  audience: DemoAudience;
  generation: number;
  sessionId: string;
}

export class DemoSessionExpiredError extends Error {
  readonly code = "demo.session_expired";

  constructor() {
    super("Demo session has expired");
    this.name = "DemoSessionExpiredError";
  }
}

export async function resolveDemoScopeForUser(
  userId: number,
): Promise<DemoScope | null> {
  const [user] = await db
    .select({ demoWorkspaceId: usersTable.demoWorkspaceId })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  if (!user?.demoWorkspaceId) return null;

  const [workspace] = await db
    .select({
      id: demoWorkspacesTable.id,
      audience: demoWorkspacesTable.audience,
      generation: demoWorkspacesTable.generation,
      status: demoWorkspacesTable.status,
      expiresAt: demoWorkspacesTable.expiresAt,
    })
    .from(demoWorkspacesTable)
    .where(eq(demoWorkspacesTable.id, user.demoWorkspaceId))
    .limit(1);

  const [session] = await db
    .select({
      id: demoWorkspaceSessionsTable.id,
      status: demoWorkspaceSessionsTable.status,
      expiresAt: demoWorkspaceSessionsTable.expiresAt,
      endedAt: demoWorkspaceSessionsTable.endedAt,
    })
    .from(demoWorkspaceSessionsTable)
    .where(
      and(
        eq(demoWorkspaceSessionsTable.workspaceId, user.demoWorkspaceId),
        eq(demoWorkspaceSessionsTable.userId, userId),
      ),
    )
    .orderBy(desc(demoWorkspaceSessionsTable.createdAt))
    .limit(1);

  const now = Date.now();
  if (
    !workspace ||
    workspace.status !== "active" ||
    workspace.expiresAt.getTime() <= now ||
    !session ||
    session.status !== "active" ||
    session.endedAt !== null ||
    session.expiresAt.getTime() <= now
  ) {
    throw new DemoSessionExpiredError();
  }

  return {
    workspaceId: workspace.id,
    audience: workspace.audience,
    generation: workspace.generation,
    sessionId: session.id,
  };
}

export function workspaceVisibilityCondition(
  column: AnyColumn,
  scope: DemoScope | null,
) {
  return scope ? eq(column, scope.workspaceId) : isNull(column);
}

export function requireMatchingDemoWorkspace(
  scope: DemoScope | null,
  resourceWorkspaceId: string | null | undefined,
): void {
  const allowed = scope
    ? resourceWorkspaceId === scope.workspaceId
    : resourceWorkspaceId == null;
  if (!allowed) throw new DemoSessionExpiredError();
}

export function demoScopeMatchesSession(
  scope: DemoScope | null,
  session: {
    demoWorkspaceId?: string;
    demoAudience?: DemoAudience;
    demoGeneration?: number;
    demoSessionId?: string;
  },
): boolean {
  if (!scope) {
    return (
      session.demoWorkspaceId === undefined &&
      session.demoAudience === undefined &&
      session.demoGeneration === undefined &&
      session.demoSessionId === undefined
    );
  }
  return (
    session.demoWorkspaceId === scope.workspaceId &&
    session.demoAudience === scope.audience &&
    session.demoGeneration === scope.generation &&
    session.demoSessionId === scope.sessionId
  );
}

export async function validateDemoSessionClaimsForUser(
  userId: number,
  session: Parameters<typeof demoScopeMatchesSession>[1],
): Promise<DemoScope | null> {
  const scope = await resolveDemoScopeForUser(userId);
  if (!demoScopeMatchesSession(scope, session)) {
    throw new DemoSessionExpiredError();
  }
  return scope;
}
