import { Router } from "express";
import { z } from "zod/v4";
import { getSessionFromRequest } from "../lib/session";
import { readEditableTask } from "../services/work-hub-task-editing";
import { sendApiError } from "../lib/apiError";
import { WorkHubAccessError } from "../work-hub/context-access";
const router = Router();
for (const path of [
  "/work-hub/tasks/:id/edit",
  "/work-hub/tasks/:id/operations/:operationId",
])
  router.get(path, async (req, res) => {
    const session = getSessionFromRequest(req);
    if (!session?.userId) {
      sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
      return;
    }
    try {
      const id = z.uuid().parse(req.params.id);
      const operationId =
        req.params.operationId === undefined
          ? undefined
          : z.uuid().parse(req.params.operationId);
      res.json(await readEditableTask(session, id, operationId));
    } catch (error) {
      if (error instanceof WorkHubAccessError) {
        sendApiError(res, error.status, error.code, error.message);
        return;
      }
      sendApiError(
        res,
        error instanceof z.ZodError ? 400 : 403,
        "work_hub.task_unavailable",
        "Review your current task access",
      );
    }
  });
export default router;
