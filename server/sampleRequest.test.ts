import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { sampleRequestRouter } from "./sampleRequest";
import type { TrpcContext } from "./_core/context";
import { MAX_BYTES, MAX_FILES } from "../shared/sampleRequest";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "nasj-test-"));
  vi.stubEnv("SAMPLE_REQUEST_DIR", dir);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});
const caller = (ip: string) =>
  sampleRequestRouter.createCaller({
    req: { ip },
    res: {},
    user: null,
  } as TrpcContext);
const sample = {
  garment: "طقم أطفال",
  productId: 45,
  fabric: "قطن",
  fit: "واسعة",
  size: "2–3",
  colors: ["أزرق", "بيج"],
  quantity: "1000+",
  email: "test@example.com",
  notes: "خياطة مزدوجة",
  language: "ar",
} as const;
const input = { ...sample, colors: [...sample.colors] };
const data = Buffer.from("%PDF-1.4\n%test\n%%EOF").toString("base64");
const file = { name: "تصميم.PDF", data };
it("persists bytes, not upload names alone, and separates requests and duplicate filenames", async () => {
  const { submit } = caller("test-save");
  const { reference } = await submit({ ...input, files: [file, file] });
  expect(reference).toMatch(/^NASJ-[0-9A-F-]{36}$/);
  const folder = path.join(dir, reference);
  const saved = JSON.parse(
    await readFile(path.join(folder, "request.json"), "utf8")
  );
  expect(saved).toMatchObject({ ...sample, reference });
  expect(saved.files[0].originalName).toBe(file.name);
  expect(saved.files[1].storedName).toBe("attachment-2.pdf");
  expect(await readFile(path.join(folder, "attachment-1.pdf"))).toEqual(
    Buffer.from(data, "base64")
  );
  const other = await submit({
    ...input,
    language: "en",
    size: undefined,
    notes: undefined,
  });
  expect(other.reference).not.toBe(reference);
  expect(await readdir(dir)).toHaveLength(2);
});
it.each([
  { files: [{ name: "../brief.pdf", data }] },
  { files: [{ name: "brief.exe", data }] },
  { files: [file, { name: "a.png", data }] },
  { files: [{ ...file, data: "abc!" }] },
  { files: Array(MAX_FILES + 1).fill(file) },
  { size: "XL" },
  { productId: 51 },
  { quantity: "150" },
  { colors: [] },
  { colors: ["بيج", "بيج"] },
  { notes: "a".repeat(1001) },
  { email: "bad" },
])("rejects invalid input %# without leaving partial files", async fields => {
  await expect(
    caller("test-invalid").submit({ ...input, ...fields } as typeof input)
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(await readdir(dir)).toEqual([]);
});
it("counts decoded bytes across files", async () => {
  const bytes = Buffer.alloc(MAX_BYTES / 2 + 1);
  bytes.write("%PDF-1.5");
  const large = { ...file, data: bytes.toString("base64") };
  await expect(
    caller("test-total").submit({ ...input, files: [large, large] })
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(await readdir(dir)).toEqual([]);
});
it("does not confirm a request if the storage location is unavailable", async () => {
  const location = path.join(dir, "occupied");
  await writeFile(location, "x");
  vi.stubEnv("SAMPLE_REQUEST_DIR", location);
  await expect(caller("test-unavailable").submit(input)).rejects.toMatchObject({
    code: "INTERNAL_SERVER_ERROR",
  });
});
it("limits anonymous writes", async () => {
  const { submit } = caller("test-rate");
  for (let i = 0; i < 10; i++) await submit(input);
  await expect(submit(input)).rejects.toMatchObject({
    code: "TOO_MANY_REQUESTS",
  });
  expect(await readdir(dir)).toHaveLength(10);
});
