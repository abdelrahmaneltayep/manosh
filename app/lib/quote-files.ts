// Files buyers attach to a storefront quote request (Phase 4). Pure and
// client-safe: the limits, and checking a file is what it says it is by its
// first bytes (not just its name or the browser's claim).

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB a file
export const MAX_FILES_PER_REQUEST = 3;
/** Whole request cap: the files plus room for the answers. */
export const MAX_UPLOAD_REQUEST_BYTES = MAX_FILES_PER_REQUEST * MAX_FILE_BYTES + 256 * 1024;

export interface AllowedFileType {
  ext: string[];
  contentType: string;
  label: string;
}

export const ALLOWED_FILE_TYPES: AllowedFileType[] = [
  { ext: ["pdf"], contentType: "application/pdf", label: "PDF" },
  { ext: ["png"], contentType: "image/png", label: "PNG" },
  { ext: ["jpg", "jpeg"], contentType: "image/jpeg", label: "JPEG" },
  { ext: ["webp"], contentType: "image/webp", label: "WEBP" },
  { ext: ["csv"], contentType: "text/csv", label: "CSV" },
  { ext: ["xlsx"], contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", label: "Excel (XLSX)" },
  { ext: ["docx"], contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "Word (DOCX)" },
];

/** For the file input's accept attribute and the help text. */
export const FILE_ACCEPT = ALLOWED_FILE_TYPES.flatMap((t) => t.ext.map((e) => `.${e}`)).join(",");
export const FILE_HELP = `${ALLOWED_FILE_TYPES.map((t) => t.label).join(", ")}, up to 5 MB`;

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** Does the content match the type? (Magic bytes; CSV must be plain text.) */
function contentMatches(type: AllowedFileType, b: Uint8Array): boolean {
  switch (type.ext[0]) {
    case "pdf":
      return startsWith(b, [0x25, 0x50, 0x44, 0x46]); // %PDF
    case "png":
      return startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpg":
      return startsWith(b, [0xff, 0xd8, 0xff]);
    case "webp":
      return startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8); // RIFF....WEBP
    case "xlsx":
    case "docx":
      return startsWith(b, [0x50, 0x4b, 0x03, 0x04]); // a zip container
    case "csv": {
      const head = b.subarray(0, 4096);
      for (const byte of head) if (byte === 0 || (byte < 0x09) || (byte > 0x0d && byte < 0x20 && byte !== 0x1b)) return false;
      return true;
    }
    default:
      return false;
  }
}

/** A safe display name: no paths or control characters, kept short, extension kept. */
export function safeFilename(name: string): string {
  const base = String(name ?? "").split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\x00-\x1F\x7F"<>|*?:]/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "file";
  if (cleaned.length <= 120) return cleaned;
  const dot = cleaned.lastIndexOf(".");
  const ext = dot > 0 ? cleaned.slice(dot) : "";
  return cleaned.slice(0, 120 - ext.length) + ext;
}

export type FileCheck = { ok: true; contentType: string; filename: string } | { ok: false; error: string };

/** Check one file: size, extension, and that its bytes match the extension. */
export function checkUpload(file: { name: string; size: number; bytes: Uint8Array }): FileCheck {
  const filename = safeFilename(file.name);
  if (file.size <= 0) return { ok: false, error: `“${filename}” is empty.` };
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: `“${filename}” is larger than 5 MB.` };
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  const type = ALLOWED_FILE_TYPES.find((t) => t.ext.includes(ext));
  if (!type) return { ok: false, error: `“${filename}” isn’t a file type we accept. Use ${FILE_HELP.replace(", up to 5 MB", "")}.` };
  if (!contentMatches(type, file.bytes)) return { ok: false, error: `“${filename}” doesn’t look like a real ${type.label} file.` };
  return { ok: true, contentType: type.contentType, filename };
}
