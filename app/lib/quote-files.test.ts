import { describe, expect, it } from "vitest";
import { checkUpload, safeFilename, MAX_FILE_BYTES } from "./quote-files";

const bytes = (...b: number[]) => new Uint8Array(b);
const PDF = bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0);
const EXE = bytes(0x4d, 0x5a, 0x90, 0);

describe("checkUpload", () => {
  it("accepts a real PDF, PNG and CSV", () => {
    expect(checkUpload({ name: "spec.pdf", size: 6, bytes: PDF })).toEqual({ ok: true, contentType: "application/pdf", filename: "spec.pdf" });
    expect(checkUpload({ name: "logo.PNG", size: 9, bytes: PNG })).toMatchObject({ ok: true, contentType: "image/png" });
    expect(checkUpload({ name: "list.csv", size: 12, bytes: new TextEncoder().encode("sku,qty\nA,2\n") })).toMatchObject({ ok: true, contentType: "text/csv" });
  });

  it("refuses a program renamed to .pdf, by its content", () => {
    expect(checkUpload({ name: "invoice.pdf", size: 4, bytes: EXE })).toEqual({ ok: false, error: "“invoice.pdf” doesn’t look like a real PDF file." });
  });

  it("refuses types outside the list, empty files and files over 5 MB", () => {
    expect(checkUpload({ name: "run.exe", size: 4, bytes: EXE })).toMatchObject({ ok: false, error: expect.stringMatching(/isn’t a file type we accept/) });
    expect(checkUpload({ name: "page.html", size: 4, bytes: bytes(0x3c, 0x68) })).toMatchObject({ ok: false });
    expect(checkUpload({ name: "a.pdf", size: 0, bytes: bytes() })).toMatchObject({ ok: false, error: expect.stringMatching(/empty/) });
    expect(checkUpload({ name: "big.pdf", size: MAX_FILE_BYTES + 1, bytes: PDF })).toMatchObject({ ok: false, error: expect.stringMatching(/larger than 5 MB/) });
  });

  it("refuses binary content posing as CSV", () => {
    expect(checkUpload({ name: "data.csv", size: 4, bytes: bytes(0x00, 0x01, 0x02, 0x03) })).toMatchObject({ ok: false });
  });
});

describe("safeFilename", () => {
  it("drops paths and unsafe characters, keeps the extension", () => {
    expect(safeFilename("../../etc/passwd")).toBe("passwd");
    expect(safeFilename("C:\\Users\\me\\PO \"final\".pdf")).toBe("PO final.pdf");
    expect(safeFilename(`${"x".repeat(200)}.pdf`)).toMatch(/^x+\.pdf$/);
    expect(safeFilename(`${"x".repeat(200)}.pdf`).length).toBe(120);
    expect(safeFilename("")).toBe("file");
  });
});
