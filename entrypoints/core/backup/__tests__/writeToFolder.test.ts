import { describe, expect, it } from "vitest";

import { uniqueFileName, writeTextToFolder } from "../writeToFolder";

/** Just enough of a directory handle: files by name, each with the text last written */
function fakeFolder(existing: string[] = []) {
  const files = new Map<string, string>(existing.map((name) => [name, "old"]));
  const folder = {
    async getFileHandle(name: string, options?: { create?: boolean }) {
      if (!files.has(name)) {
        if (!options?.create) throw new DOMException("missing", "NotFoundError");
        files.set(name, "");
      }
      return {
        async createWritable() {
          let text = "";
          return {
            async write(value: string) {
              text += value;
            },
            async close() {
              files.set(name, text);
            },
            async abort() {},
          };
        },
      };
    },
  };
  return { files, folder: folder as unknown as FileSystemDirectoryHandle };
}

describe("uniqueFileName", () => {
  it("keeps a free name", async () => {
    expect((await uniqueFileName(fakeFolder().folder, "backup.json"))).toBe("backup.json");
  });

  it("numbers a taken name before the extension", async () => {
    const { folder } = fakeFolder(["backup.json", "backup (1).json"]);
    expect(await uniqueFileName(folder, "backup.json")).toBe("backup (2).json");
  });
});

describe("writeTextToFolder", () => {
  it("overwrites the named file", async () => {
    const { files, folder } = fakeFolder(["backup.json"]);
    expect(await writeTextToFolder(folder, "backup.json", "new", true)).toBe("backup.json");
    expect(files.get("backup.json")).toBe("new");
  });

  it("adds a number instead of replacing when overwrite is off", async () => {
    const { files, folder } = fakeFolder(["backup.json"]);
    expect(await writeTextToFolder(folder, "backup.json", "new", false)).toBe("backup (1).json");
    expect(files.get("backup.json")).toBe("old");
    expect(files.get("backup (1).json")).toBe("new");
  });
});
