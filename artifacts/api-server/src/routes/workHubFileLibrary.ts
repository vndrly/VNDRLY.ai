import {videoByteRange} from "../work-hub/video-range";
import {
  indexMeetingRepositoryFile,
  meetingRepositoryAccess,
} from "../work-hub/repository-meeting-files";
import { getObjectStore } from "../lib/objectStore";
import { indexChannelRepositoryFile } from "../work-hub/repository-file-reference";
import { Router, type IRouter, type Response } from "express";
import { randomBytes, createHash } from "node:crypto";
import { and, eq, desc, sql, or, isNull } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  usersTable as users,
  userOrgMembershipsTable as memberships,
  workHubFilesTable as files,
  workHubChannelMembersTable as channelMembers,
  workHubFileLibraryTable as library,
  workHubMeetingChatTable as meetingChat,
  workHubMeetingOccurrencesTable as meetingOccurrences,
  workHubMeetingsTable as meetings,
} from "@workspace/db";
import { workHubCommandEnvelopeSchema } from "@workspace/api-zod";
import { getSessionFromRequest, type SessionPayload } from "../lib/session";
import { resolveChannelAccess } from "../work-hub/queries";
import { WorkHubAccessError } from "../work-hub/context-access";
import { executeWorkHubCommand } from "../work-hub/commands";
import { appendWorkHubAudit } from "../work-hub/audit";
import { ObjectStorageService } from "../lib/objectStorage";
import { absoluteUploadUrl } from "../lib/uploadUrl";
import { isWorkHubEnabled } from "../work-hub/feature-access";
import { channelFileReference } from "../work-hub/channel-file-reference";
import {
  requireRepositoryDocumentAccess,
  repositoryFolder,
} from "../work-hub/vendor-repository";
const router: IRouter = Router();
const storage = new ObjectStorageService();
const ownerSchema = z.object({
  type: z.enum(["vendor", "partner"]),
  id: z.coerce.number().int().positive(),
});
type Owner = z.infer<typeof ownerSchema>;
type Actor = SessionPayload & { userId: number };
type Document = typeof library.$inferSelect;
class FileError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const scope = (owner: Owner) =>
  and(eq(library.orgType, owner.type), eq(library.orgId, owner.id));
const ownerOf = (doc: Document): Owner => ({
  type: doc.orgType as Owner["type"],
  id: doc.orgId,
});
async function membership(actor: Actor, owner: Owner) {
  const [row] = await db
    .select()
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, actor.userId),
        eq(memberships.orgType, owner.type),
        eq(
          owner.type === "vendor"
            ? memberships.vendorId
            : memberships.partnerId,
          owner.id,
        ),
      ),
    )
    .limit(1);
  return row;
}
async function documentAccess(actor: Actor, doc: Document, manage = false) {
  await requireRepositoryDocumentAccess(
    db,
    actor,
    doc,
    manage ? "edit" : "read",
  );
  if (doc.kind !== "document") throw new FileError(404, "File not found");
  if (doc.data.scope === "meeting") {
    await meetingRepositoryAccess(db, actor, doc, manage);
    return;
  }
  if (doc.data.scope === "personal") {
    if (
      doc.createdBy !== actor.userId ||
      !(await membership(actor, ownerOf(doc)))
    )
      throw new FileError(404, "File not found");
    return;
  }
  if (doc.data.scope === "channel") {
    const { channel } = await resolveChannelAccess(
      actor,
      String(doc.data.channelId),
      "file.download",
    );
    if (
      channel.ownerOrgType !== doc.orgType ||
      channel.ownerOrgId !== doc.orgId
    )
      throw new FileError(404, "File not found");
  } else if (!(await membership(actor, ownerOf(doc))))
    throw new FileError(404, "File not found");
  if (
    manage &&
    doc.createdBy !== actor.userId &&
    (doc.data.scope !== "company" ||
      (!doc.data.folderId && !doc.data.tripId)) &&
    (await membership(actor, ownerOf(doc)))?.role !== "admin"
  )
    throw new FileError(
      403,
      "Only the file owner or company administrator may manage this file",
    );
}
async function canManageDocument(actor: Actor, doc: Document) {
  try {
    await documentAccess(actor, doc, true);
    return true;
  } catch {
    return false;
  }
}
async function loadDocument(id: string) {
  const [doc] = await db
    .select()
    .from(library)
    .where(and(eq(library.id, id), eq(library.kind, "document")))
    .limit(1);
  if (!doc) throw new FileError(404, "File not found");
  return doc;
}
function failure(res: Response, error: unknown) {
  return res
    .status(
      error instanceof FileError || error instanceof WorkHubAccessError
        ? error.status
        : 400,
    )
    .json({
      message: error instanceof Error ? error.message : "Invalid file request",
    });
}
async function serve(
  res: Response,
  doc: Document,
  versionId?: string,
  preview = false,
  media?: {range?:string},
) {
  if (doc.data.state !== "active") throw new FileError(404, "File not found");
  if (doc.data.scope === "meeting") {
    if (versionId && versionId !== doc.data.currentFileId)
      throw new FileError(404, "Version not found");
    const object = await getObjectStore().getObject(
      `/objects/meetings/${doc.data.occurrenceId}/${doc.data.sourceMeetingFileId}`,
    );
    if (!object) throw new FileError(404, "File not found");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(String(doc.data.name))}`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    return res.type("application/octet-stream").send(object.body);
  }
  const versions = doc.data.versions as string[];
  const id = versionId ?? String(doc.data.currentFileId);
  if (!versions.includes(id)) throw new FileError(404, "Version not found");
  const [file] = await db
    .select()
    .from(files)
    .where(
      and(
        eq(files.id, id),
        or(eq(files.state, "managed"), eq(files.state, "finalized")),
      ),
    )
    .limit(1);
  if (
    !file ||
    file.ownerOrgId !== doc.orgId ||
    file.ownerOrgType !== doc.orgType ||
    (file.state === "finalized" &&
      !(
        doc.data.scope === "personal" &&
        doc.createdBy === file.uploadedById &&
        doc.data.sourceFileId === file.id
      ) &&
      !(
        (doc.data.sourceFileId === file.id &&
          doc.data.channelId === file.channelId) ||
        (doc.data.scope === "channel" &&
          doc.recordKey === `channel-file:${doc.data.channelId}:${file.id}` &&
          versions.length === 1)
      ))
  )
    throw new FileError(404, "File not found");
  const object = await storage.getStoredObject(file.storageKey);
  if (
    object.body.length !== file.byteSize ||
    createHash("sha256").update(object.body).digest("hex") !==
      file.checksumSha256
  )
    throw new FileError(409, "Stored file failed integrity verification");
  if(media){
    if(!/^video\/(mp4|webm|ogg|quicktime|x-m4v)$/.test(file.contentType))throw new FileError(415,"This file is not a supported video");
    res.setHeader("Content-Type",file.contentType);
    res.setHeader("Content-Disposition",`inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Cache-Control","private, no-store");
    res.setHeader("Accept-Ranges","bytes");
    let range;try{range=videoByteRange(media.range,object.body.length);}catch{res.setHeader("Content-Range",`bytes */${object.body.length}`);return res.status(416).end();}
    if(range){res.setHeader("Content-Range",`bytes ${range.start}-${range.end}/${object.body.length}`);res.setHeader("Content-Length",range.end-range.start+1);return res.status(206).send(object.body.subarray(range.start,range.end+1));}
    res.setHeader("Content-Length",object.body.length);return res.send(object.body);
  }
  // Active formats never execute in the application origin, even through public links.
  const canPreview =
    /^(image\/(png|jpeg|gif|webp)|application\/pdf|text\/plain)$/.test(
      file.contentType,
    );
  res.setHeader(
    "Content-Type",
    canPreview ? file.contentType : "application/octet-stream",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Disposition",
    `${preview && canPreview ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
  );
  return res.send(object.body);
}
router.use("/work-hub/file-library", async (_req, res, next) => {
  if (!(await isWorkHubEnabled())) return res.sendStatus(404);
  return next();
});
router.get("/work-hub/file-library/public/:token", async (req, res) => {
  try {
    const token = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(req.params.token);
    const [link] = await db
      .select()
      .from(library)
      .where(
        and(
          eq(library.kind, "share"),
          eq(
            library.recordKey,
            createHash("sha256").update(token).digest("hex"),
          ),
        ),
      )
      .limit(1);
    if (!link) throw new FileError(404, "Link not found");
    if (
      link.data.revoked ||
      !(new Date(String(link.data.expiresAt)).getTime() > Date.now())
    )
      throw new FileError(403, "Link unavailable");
    const doc = await loadDocument(String(link.data.documentId));
    if (doc.orgId !== link.orgId || doc.orgType !== link.orgType)
      throw new FileError(404, "File not found");
    return await serve(res, doc, String(link.data.versionId));
  } catch (error) {
    return failure(res, error);
  }
});
async function legacyFileAccess(actor: Actor, file: typeof files.$inferSelect) {
  if (file.state !== "finalized") throw new FileError(404, "File not found");
  if (file.channelId) {
    const { channel } = await resolveChannelAccess(
      actor,
      file.channelId,
      "file.download",
    );
    if (
      channel.ownerOrgType !== file.ownerOrgType ||
      channel.ownerOrgId !== file.ownerOrgId
    )
      throw new FileError(404, "File not found");
  } else if (
    !(await membership(actor, {
      type: file.ownerOrgType as "vendor" | "partner",
      id: file.ownerOrgId,
    }))
  )
    throw new FileError(404, "File not found");
}
router.get("/work-hub/file-library/legacy", async (req, res) => {
  try {
    const actor = getSessionFromRequest(req) as Actor | null;
    if (!actor?.userId) return res.sendStatus(401);
    const candidates = await db
      .select({ file: files, uploaderName: users.displayName })
      .from(files)
      .leftJoin(users, eq(users.id, files.uploadedById))
      .where(eq(files.state, "finalized"))
      .orderBy(desc(files.finalizedAt));
    const visible = [];
    for (const { file, uploaderName } of candidates) {
      try {
        await legacyFileAccess(actor, file);
        visible.push({
          id: file.id,
          fileName: file.fileName,
          contentType: file.contentType,
          byteSize: file.byteSize,
          finalizedAt: file.finalizedAt,
          uploaderName,
        });
      } catch {}
    }
    return res.json(visible);
  } catch (error) {
    return failure(res, error);
  }
});
router.get("/work-hub/file-library/legacy/:id/download", async (req, res) => {
  try {
    const actor = getSessionFromRequest(req) as Actor | null;
    if (!actor?.userId) return res.sendStatus(401);
    const [file] = await db
      .select()
      .from(files)
      .where(eq(files.id, z.string().uuid().parse(req.params.id)))
      .limit(1);
    if (!file) throw new FileError(404, "File not found");
    await legacyFileAccess(actor, file);
    const object = await storage.getStoredObject(file.storageKey);
    const safe =
      /^(image\/(png|jpeg|gif|webp)|application\/pdf|text\/plain)$/.test(
        file.contentType,
      );
    res.setHeader(
      "Content-Type",
      safe ? file.contentType : "application/octet-stream",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Disposition",
      (req.query.preview === "1" && safe ? "inline" : "attachment") +
        "; filename*=UTF-8''" +
        encodeURIComponent(file.fileName),
    );
    return res.send(object.body);
  } catch (error) {
    return failure(res, error);
  }
});
router.post("/work-hub/file-library/sync-references", async (req, res) => {
  try {
    const actor = getSessionFromRequest(req) as Actor | null;
    if (!actor?.userId) return res.sendStatus(401);
    const owner = ownerSchema.parse(req.body);
    if (!(await membership(actor, owner)))
      throw new FileError(403, "Company membership required");
    const existing = await db
      .select({ file: files })
      .from(files)
      .leftJoin(library, eq(library.id, files.id))
      .where(
        and(
          eq(files.ownerOrgType, owner.type),
          eq(files.ownerOrgId, owner.id),
          eq(files.state, "finalized"),
          isNull(library.id),
        ),
      )
      .limit(5000);
    let indexed = 0;
    for (const { file } of existing) {
      try {
        await legacyFileAccess(actor, file);
      } catch {
        continue;
      }
      await db.transaction((tx) => indexChannelRepositoryFile(tx, file));
      indexed++;
    }
    const meetingFiles = await db
      .select({ message: meetingChat })
      .from(meetingChat)
      .innerJoin(
        meetingOccurrences,
        eq(meetingOccurrences.id, meetingChat.occurrenceId),
      )
      .innerJoin(meetings, eq(meetings.id, meetingOccurrences.meetingId))
      .leftJoin(library, eq(library.id, meetingChat.id))
      .where(
        and(
          eq(meetings.ownerOrgType, owner.type),
          eq(meetings.ownerOrgId, owner.id),
          isNull(library.id),
          sql`${meetingChat.attachment} IS NOT NULL`,
        ),
      )
      .limit(5000);
    for (const { message } of meetingFiles) {
      try {
        await meetingRepositoryAccess(db, actor, {
          orgType: owner.type,
          orgId: owner.id,
          data: { sourceMeetingFileId: message.id },
        });
      } catch {
        continue;
      }
      await db.transaction((tx) =>
        indexMeetingRepositoryFile(tx, message, owner),
      );
      indexed++;
    }
    return res.json({ indexed });
  } catch (error) {
    return failure(res, error);
  }
});
router.get("/work-hub/file-library", async (req, res) => {
  try {
    const actor = getSessionFromRequest(req) as Actor | null;
    if (!actor?.userId) return res.sendStatus(401);
    const owner = ownerSchema.parse({
      type: req.query.orgType,
      id: req.query.orgId,
    });
    const candidates = await db
      .select()
      .from(library)
      .where(and(eq(library.kind, "document"), or(scope(owner), and(sql`${library.data}->>'scope' = 'channel'`, sql`EXISTS (SELECT 1 FROM ${channelMembers} cm WHERE cm.channel_id::text = ${library.data}->>'channelId' AND cm.user_id = ${actor.userId})`))))
      .orderBy(desc(library.updatedAt));
    const favorites = await db
      .select()
      .from(library)
      .where(
        and(eq(library.kind, "favorite"), eq(library.createdBy, actor.userId)),
      );
    const documents = [];
    for (const doc of candidates) {
      if (
        req.query.purpose === "training" &&
        (doc.orgType !== owner.type ||
          doc.orgId !== owner.id ||
          doc.data.purpose !== "training")
      )
        continue;
      try {
        await documentAccess(actor, doc);
        documents.push({
          ...doc,
          favorite: favorites.some(
            (f) => f.data.documentId === doc.id && f.data.active,
          ),
          canManage: await canManageDocument(actor, doc),
          capabilities: {
            canDownload:
              doc.data.state === "active" && !!doc.data.currentFileId,
            canManage: await canManageDocument(actor, doc),
          },
        });
      } catch {}
    }
    return res.json(documents);
  } catch (error) {
    return failure(res, error);
  }
});
// Managed document IDs are distinct from legacy finalized work_hub_files IDs.
// Read through the same authorization boundary as download, never the legacy index.
router.get("/work-hub/file-library/:id", async (req, res) => {
  try {
    const actor = getSessionFromRequest(req) as Actor | null;
    if (!actor?.userId) return res.sendStatus(401);
    const doc = await loadDocument(z.string().uuid().parse(req.params.id));
    await documentAccess(actor, doc);
    const canManage = await canManageDocument(actor, doc);
    res.setHeader("Cache-Control", "no-store");
    return res.json({
      id: doc.id,
      subjectType: "document",
      title: String(doc.data.name ?? "File"),
      status: doc.data.state,
      updatedAt: doc.updatedAt,
      contentType: doc.data.contentType,
      byteSize: doc.data.byteSize,
      capabilities: {
        canDownload: doc.data.state === "active" && !!doc.data.currentFileId,
        canManage,
      },
    });
  } catch (error) {
    return failure(res, error);
  }
});
router.get("/work-hub/file-library/:id/video",async(req,res)=>{
 try{
  const actor=getSessionFromRequest(req) as Actor|null;if(!actor?.userId)return res.sendStatus(401);
  const doc=await loadDocument(z.uuid().parse(req.params.id));await documentAccess(actor,doc);
  return await serve(res,doc,req.query.version?z.uuid().parse(req.query.version):undefined,false,{range:req.header("range")});
 }catch(error){return failure(res,error);}
});
router.get("/work-hub/file-library/:id/download", async (req, res) => {
  try {
    const actor = getSessionFromRequest(req) as Actor | null;
    if (!actor?.userId) return res.sendStatus(401);
    const doc = await loadDocument(z.string().uuid().parse(req.params.id));
    await documentAccess(actor, doc);
    return await serve(
      res,
      doc,
      req.query.version
        ? z.string().uuid().parse(req.query.version)
        : undefined,
      req.query.preview === "1",
    );
  } catch (error) {
    return failure(res, error);
  }
});
router.get("/work-hub/file-library/:id/versions", async (req, res) => {
  try {
    const actor = getSessionFromRequest(req) as Actor | null;
    if (!actor?.userId) return res.sendStatus(401);
    const doc = await loadDocument(z.string().uuid().parse(req.params.id));
    await documentAccess(actor, doc);
    const rows = [];
    for (const id of doc.data.versions as string[]) {
      const [file] = await db
        .select({
          id: files.id,
          fileName: files.fileName,
          contentType: files.contentType,
          byteSize: files.byteSize,
          createdAt: files.createdAt,
        })
        .from(files)
        .where(eq(files.id, id));
      if (file) rows.push(file);
    }
    return res.json(rows);
  } catch (error) {
    return failure(res, error);
  }
});
router.post("/work-hub/file-library/:action", async (req, res) => {
  try {
    const actor = getSessionFromRequest(req) as Actor | null;
    if (!actor?.userId) return res.sendStatus(401);
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const owner = ownerSchema.parse(envelope.owner);
    if (
      envelope.context.kind !== "organization" ||
      String(envelope.context.id) !== String(owner.id)
    )
      throw new FileError(403, "Owner context mismatch");
    const action = String(req.params.action);
    // Replays must pass current authorization before the operation cache is read.
    const replayPayload = z
      .object({
        id: z.string().uuid().optional(),
        documentId: z.string().uuid().optional(),
        scope: z.enum(["personal", "company", "channel"]).optional(),
        channelId: z.string().uuid().optional(),
      })
      .passthrough()
      .parse(envelope.payload);
    if (action === "reserve") {
      if (typeof replayPayload.folderId === "string")
        await repositoryFolder(
          db,
          actor,
          z.uuid().parse(replayPayload.folderId),
          "write",
        );
      if (typeof replayPayload.tripId === "string")
        await requireRepositoryDocumentAccess(
          db,
          actor,
          {
            orgType: owner.type,
            orgId: owner.id,
            data: {
              scope: "company",
              tripId: z.uuid().parse(replayPayload.tripId),
            },
          },
          "write",
        );
    }
    const replayDocumentId = replayPayload.id ?? replayPayload.documentId;
    if (replayDocumentId) {
      const replayDocument = await loadDocument(replayDocumentId);
      await documentAccess(actor, replayDocument, action !== "favorite");
      if (action === "share-to-channel") {
        const { channel } = await resolveChannelAccess(
          actor,
          z.string().uuid().parse(replayPayload.channelId),
          "file.upload",
        );
        channelFileReference(replayDocument, channel, actor.userId);
      }
      if (
        replayDocument.orgId !== owner.id ||
        replayDocument.orgType !== owner.type
      )
        throw new FileError(403, "File owner mismatch");
    } else if (
      action === "reserve" &&
      replayPayload.scope === "channel" &&
      replayPayload.channelId
    ) {
      const { channel } = await resolveChannelAccess(
        actor,
        replayPayload.channelId,
        "channel.write",
      );
      if (
        channel.ownerOrgId !== owner.id ||
        channel.ownerOrgType !== owner.type
      )
        throw new FileError(403, "Channel owner mismatch");
    } else if (!(await membership(actor, owner)))
      throw new FileError(403, "Company membership required");
    const result = await executeWorkHubCommand(
      { userId: actor.userId, source: "web" },
      `file-library.${action}`,
      envelope,
      async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`file-library:${owner.type}:${owner.id}`}))`,
        );
        if (action === "reserve") {
          const p = z
            .object({
              documentId: z.string().uuid().optional(),
              purpose: z.literal("training").optional(),
              folderId: z.uuid().optional(),
              tripId: z.uuid().optional(),
              uploadSource: z
                .enum([
                  "repository",
                  "training",
                  "conversation",
                  "meeting",
                  "travel",
                ])
                .optional(),
              scope: z.enum(["personal", "company", "channel"]),
              channelId: z.string().uuid().optional(),
              fileName: z.string().trim().min(1).max(255),
              contentType: z.string().min(1).max(120),
              byteSize: z
                .number()
                .int()
                .positive()
                .max(25 * 1024 * 1024),
              checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
            })
            .strict()
            .parse(envelope.payload);
          if (p.purpose === "training" && p.scope !== "company")
            throw new FileError(
              400,
              "Training materials must belong to the company training library",
            );
          if (p.folderId)
            await repositoryFolder(tx, actor, p.folderId, "write");
          if (p.tripId)
            await requireRepositoryDocumentAccess(
              tx,
              actor,
              {
                orgType: owner.type,
                orgId: owner.id,
                data: { scope: "company", tripId: p.tripId },
              },
              "write",
            );
          let doc: Document;
          if (p.documentId) {
            doc = await loadDocument(p.documentId);
            await documentAccess(actor, doc, true);
            if (
              doc.orgId !== owner.id ||
              doc.orgType !== owner.type ||
              doc.data.state !== "active"
            )
              throw new FileError(403, "File owner mismatch or recycled file");
          } else {
            if (p.scope !== "channel" && !(await membership(actor, owner)))
              throw new FileError(403, "Company membership required");
            if (p.scope === "channel") {
              if (!p.channelId) throw new FileError(400, "Channel is required");
              const { channel } = await resolveChannelAccess(
                actor,
                p.channelId,
                "channel.write",
              );
              if (
                channel.ownerOrgId !== owner.id ||
                channel.ownerOrgType !== owner.type
              )
                throw new FileError(403, "Channel owner mismatch");
            }
            [doc] = await tx
              .insert(library)
              .values({
                orgType: owner.type,
                orgId: owner.id,
                kind: "document",
                recordKey: envelope.operationId,
                createdBy: actor.userId,
                data: {
                  scope: p.scope,
                  ...(p.purpose ? { purpose: p.purpose } : {}),
                  ...(p.folderId ? { folderId: p.folderId } : {}),
                  ...(p.tripId ? { tripId: p.tripId } : {}),
                  uploadSource:
                    p.uploadSource ??
                    (p.purpose === "training"
                      ? "training"
                      : p.scope === "channel"
                        ? "conversation"
                        : "repository"),
                  channelId: p.scope === "channel" ? p.channelId : null,
                  name: p.fileName,
                  state: "active",
                  versions: [],
                  currentFileId: null,
                },
              })
              .returning();
          }
          const descriptor = storage.getUploadDescriptor();
          const [file] = await tx
            .insert(files)
            .values({
              ownerOrgType: owner.type,
              ownerOrgId: owner.id,
              channelId: doc.data.channelId as string | null,
              uploadedById: actor.userId,
              storageKey: descriptor.objectPath,
              fileName: p.fileName,
              contentType: p.contentType,
              byteSize: p.byteSize,
              checksumSha256: p.checksumSha256,
              state: "managed_reserved",
              mediaMetadata: { documentId: doc.id },
              expiresAt: new Date(Date.now() + 86400000),
            })
            .returning();
          return {
            documentId: doc.id,
            fileId: file.id,
            objectPath: file.storageKey,
            uploadURL: absoluteUploadUrl(req, descriptor.uploadURL),
          };
        }
        const p = z
          .object({
            id: z.string().uuid(),
            fileId: z.string().uuid().optional(),
            active: z.boolean().optional(),
            expiresInDays: z.number().int().min(1).max(30).optional(),
            shareId: z.string().uuid().optional(),
            channelId: z.string().uuid().optional(),
          })
          .strict()
          .parse(envelope.payload);
        const doc = await loadDocument(p.id);
        await documentAccess(actor, doc, action !== "favorite");
        if (doc.orgId !== owner.id || doc.orgType !== owner.type)
          throw new FileError(403, "File owner mismatch");
        let data = { ...doc.data };
        if (action === "share-to-channel") {
          if (doc.data.scope === "meeting")
            throw new FileError(
              400,
              "Use the meeting's existing file sharing controls for this attachment",
            );
          const { channel } = await resolveChannelAccess(
            actor,
            z.string().uuid().parse(p.channelId),
            "file.upload",
            tx,
          );
          const reference = channelFileReference(doc, channel, actor.userId);
          const [saved] = await tx
            .insert(library)
            .values(reference)
            .onConflictDoNothing()
            .returning();
          if (!saved) {
            const [existing] = await tx
              .select()
              .from(library)
              .where(
                and(
                  scope(owner),
                  eq(library.kind, "document"),
                  eq(library.recordKey, reference.recordKey),
                ),
              )
              .limit(1);
            if (!existing || existing.data.state !== "active")
              throw new FileError(
                409,
                "This channel's shared file is recycled; restore it before sharing again",
              );
            return existing;
          }
          await appendWorkHubAudit(
            {
              actorUserId: actor.userId,
              owner,
              action: "file.shared_to_channel",
              subjectType: "file",
              subjectId: saved.id,
              source: "web",
              operationId: envelope.operationId,
              metadata: {
                documentId: doc.id,
                channelId: channel.id,
                fileId: doc.data.currentFileId,
              },
            },
            tx,
          );
          return saved;
        } else if (action === "finalize") {
          if (data.state !== "active" || !p.fileId)
            throw new FileError(409, "Active file and upload required");
          const [file] = await tx
            .select()
            .from(files)
            .where(eq(files.id, p.fileId))
            .limit(1);
          if (
            !file ||
            file.uploadedById !== actor.userId ||
            file.mediaMetadata?.documentId !== doc.id ||
            file.state !== "managed_reserved" ||
            !file.expiresAt ||
            file.expiresAt.getTime() < Date.now()
          )
            throw new FileError(403, "Upload reservation mismatch or expired");
          const object = await storage.getStoredObject(file.storageKey);
          if (
            object.body.length !== file.byteSize ||
            createHash("sha256").update(object.body).digest("hex") !==
              file.checksumSha256
          )
            throw new FileError(409, "Uploaded bytes do not match reservation");
          await storage.trySetObjectEntityAclPolicy(file.storageKey, {
            owner: `workhub-file:${file.id}`,
            visibility: "private",
          });
          await tx
            .update(files)
            .set({ state: "managed", finalizedAt: new Date(), expiresAt: null })
            .where(eq(files.id, file.id));
          data = {
            ...data,
            currentFileId: file.id,
            name: file.fileName,
            contentType: file.contentType,
            byteSize: file.byteSize,
            versions: [...(data.versions as string[]), file.id],
          };
        } else if (action === "recycle" || action === "restore") {
          data.state = action === "recycle" ? "recycled" : "active";
          if (action === "recycle") {
            const links = await tx
              .select()
              .from(library)
              .where(
                and(
                  scope(owner),
                  eq(library.kind, "share"),
                  sql`${library.data}->>'documentId' = ${doc.id}`,
                ),
              );
            for (const link of links)
              await tx
                .update(library)
                .set({
                  data: { ...link.data, revoked: true },
                  updatedAt: new Date(),
                })
                .where(eq(library.id, link.id));
          }
        } else if (action === "favorite") {
          const [saved] = await tx
            .insert(library)
            .values({
              orgType: owner.type,
              orgId: owner.id,
              kind: "favorite",
              recordKey: `${actor.userId}:${doc.id}`,
              createdBy: actor.userId,
              data: { documentId: doc.id, active: p.active ?? true },
            })
            .onConflictDoUpdate({
              target: [
                library.orgType,
                library.orgId,
                library.kind,
                library.recordKey,
              ],
              set: {
                data: { documentId: doc.id, active: p.active ?? true },
                updatedAt: new Date(),
              },
            })
            .returning();
          return saved;
        } else if (action === "share") {
          if (data.state !== "active" || !data.currentFileId)
            throw new FileError(409, "Finalized active file required");
          const token = randomBytes(32).toString("hex");
          const expiresAt = new Date(
            Date.now() + (p.expiresInDays ?? 7) * 86400000,
          ).toISOString();
          const [link] = await tx
            .insert(library)
            .values({
              orgType: owner.type,
              orgId: owner.id,
              kind: "share",
              recordKey: createHash("sha256").update(token).digest("hex"),
              createdBy: actor.userId,
              data: {
                documentId: doc.id,
                versionId: data.currentFileId,
                expiresAt,
                revoked: false,
              },
            })
            .returning();
          await appendWorkHubAudit(
            {
              actorUserId: actor.userId,
              owner,
              action: "file.shared",
              subjectType: "file",
              subjectId: doc.id,
              source: "web",
              operationId: envelope.operationId,
            },
            tx,
          );
          return { id: link.id, documentId: doc.id, token, expiresAt };
        } else if (action === "revoke-share") {
          // A reviewed share ID revokes only that link; legacy UI callers without an
          // ID explicitly use the existing revoke-all action for this document.
          const links = await tx
            .select()
            .from(library)
            .where(
              and(
                scope(owner),
                eq(library.kind, "share"),
                sql`${library.data}->>'documentId' = ${doc.id}`,
              ),
            );
          const selected = p.shareId
            ? links.filter((link) => link.id === p.shareId)
            : links;
          if (p.shareId && !selected.length)
            throw new FileError(404, "Share not found");
          for (const link of selected)
            await tx
              .update(library)
              .set({
                data: { ...link.data, revoked: true },
                updatedAt: new Date(),
              })
              .where(eq(library.id, link.id));
        } else throw new FileError(400, "Unknown file action");
        const [saved] = await tx
          .update(library)
          .set({
            data: { ...data, updatedBy: actor.userId },
            updatedAt: new Date(),
          })
          .where(eq(library.id, doc.id))
          .returning();
        await appendWorkHubAudit(
          {
            actorUserId: actor.userId,
            owner,
            action: `file.${action}`,
            subjectType: "file",
            subjectId: doc.id,
            source: "web",
            operationId: envelope.operationId,
          },
          tx,
        );
        return saved;
      },
    );
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
});
export default router;
