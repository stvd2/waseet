import { submitSample, NasjError } from "../shared/nasj";
import { TRPCError } from "@trpc/server";
import { randomUUID } from "node:crypto";

import {
  mkdir,
  rename,
  rm,
  writeFile,
  realpath,
  statfs,
} from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  MAX_BYTES,
  MAX_FILES,
  childSizes,
  isChildGarment,
  fileType,
  sampleFields,
  catalogSamples,
} from "../shared/sampleRequest";
import { router, publicProcedure } from "./_core/trpc";

const requestSchema = sampleFields
  .extend({
    files: z
      .array(
        z.object({
          name: z.string().refine(name => !!fileType(name)),
          data: z
            .string()
            .min(4)
            .max(4 * Math.ceil(MAX_BYTES / 3)),
        })
      )
      .max(MAX_FILES)
      .default([]),
  })
  .refine(
    input =>
      !input.size ||
      isChildGarment(input.garment) === childSizes.some(s => s === input.size)
  )
  .refine(
    input =>
      input.productId === undefined ||
      catalogSamples.some(
        it => it.productId === input.productId && it.id === input.garment
      )
  );
type RequestData = z.infer<typeof requestSchema>;

function decodeAttachment(
  file: RequestData["files"][number],
  remaining: number
) {
  const ext = fileType(file.name);
  const invalid = () =>
    new TRPCError({ code: "BAD_REQUEST", message: "INVALID_ATTACHMENT" });
  if (!ext || file.data.length > 4 * Math.ceil(remaining / 3)) throw invalid();
  const bytes = Buffer.from(file.data, "base64");
  if (
    !bytes.length ||
    bytes.length > remaining ||
    bytes.toString("base64") !== file.data
  )
    throw invalid();
  const header = bytes.subarray(0, 32).toString("latin1");
  const pdf = header.startsWith("%PDF-");
  const matches = {
    png: header.startsWith("\x89PNG\r\n\x1a\n"),
    jpg: header.startsWith("\xff\xd8\xff"),
    jpeg: header.startsWith("\xff\xd8\xff"),
    pdf,
    ai: pdf || header.startsWith("%!PS-Adobe-"),
    psd: header.startsWith("8BPS"),
  };
  if (!matches[ext]) throw invalid();
  return { bytes, ext };
}

// Limit anonymous writes per server process. Never persist client addresses.
const attempts = new Map<string, { until: number; count: number }>();
function throttle(client: string) {
  const now = Date.now();
  for (const [key, bucket] of attempts)
    if (bucket.until <= now) attempts.delete(key);
  const active = attempts.get(client);
  if ((active && active.count >= 10) || (!active && attempts.size >= 5000)) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "SAMPLE_LIMIT" });
  }
  attempts.set(
    client,
    active
      ? { ...active, count: active.count + 1 }
      : { until: now + 600000, count: 1 }
  );
}

async function persist(input: RequestData, token?: string) {
  const { files, ...fields } = input;
  let remaining = MAX_BYTES;
  const uploads = files.map((file, i) => {
    const { bytes, ext } = decodeAttachment(file, remaining);
    remaining -= bytes.length;
    return {
      bytes,
      meta: {
        originalName: file.name,
        storedName: `attachment-${i + 1}.${ext}`,
        size: bytes.length,
      },
    };
  });
  const reference = "NASJ-" + randomUUID().toUpperCase();
  if (token)
    return submitSample(token, reference.slice(5).toLowerCase(), fields, files);
  if (!process.env.SAMPLE_REQUEST_DIR)
    throw new TRPCError({ code: "UNAUTHORIZED", message: "GUEST_REQUIRED" });
  const dir = path.resolve(process.env.SAMPLE_REQUEST_DIR);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const base = await realpath(dir);
  for (const location of ["client", "dist/public"]) {
    const rel = path.relative(path.resolve(location), base);
    if (
      !rel ||
      (!path.isAbsolute(rel) &&
        rel !== ".." &&
        !rel.startsWith(".." + path.sep))
    )
      throw Error("SAMPLE_REQUEST_DIR must be private.");
  }
  const disk = await statfs(base);
  if (disk.bavail * disk.bsize < MAX_BYTES * 2)
    throw Error("Insufficient storage");
  const staging = path.join(base, ".writing-" + reference);
  await mkdir(staging, { mode: 0o700 });
  try {
    for (const { bytes, meta } of uploads)
      await writeFile(path.join(staging, meta.storedName), bytes, {
        mode: 0o600,
        flag: "wx",
      });
    const metadata = {
      reference,
      createdAt: new Date().toISOString(),
      ...fields,
      files: uploads.map(u => u.meta),
    };
    await writeFile(
      path.join(staging, "request.json"),
      JSON.stringify(metadata, null, 2),
      { mode: 0o600, flag: "wx" }
    );
    await rename(staging, path.join(base, reference));
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  return { reference };
}
export const sampleRequestRouter = router({
  submit: publicProcedure
    .input(requestSchema)
    .mutation(async ({ input, ctx }) => {
      throttle(ctx.req.ip || ctx.req.socket.remoteAddress || "unknown");
      try {
        return await persist(
          input,
          ctx.req.headers?.["x-nasj-guest"] as string | undefined
        );
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        if (error instanceof NasjError)
          throw new TRPCError({
            code: error.status === 401 ? "UNAUTHORIZED" : "BAD_REQUEST",
            message: error.message,
          });
        console.error(
          "Sample storage error",
          (error as NodeJS.ErrnoException).code || "unavailable"
        );
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "SAMPLE_STORAGE_UNAVAILABLE",
        });
      }
    }),
});
