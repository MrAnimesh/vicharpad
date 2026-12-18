import { strToU8, zipSync, type Zippable } from "fflate";
import { buildExport } from "./export";

let archiveName = "";
let entries: Zippable = {};
self.onmessage = ({ data }) => {
  try {
    if (data === "download") {
      const zip = zipSync(entries, { level: 4 });
      self.postMessage(
        { zip, filename: archiveName },
        { transfer: [zip.buffer] },
      );
      return;
    }
    const { files, count, folders, filename } = buildExport(
      data.workspace,
      data.scope,
      data.options,
      (n) => self.postMessage({ progress: n }),
    );
    archiveName = filename;
    let bytes = 0;
    entries = {};
    for (const file of files) {
      const encoded = strToU8(file.content);
      entries[file.path] = encoded;
      bytes += encoded.length;
    }
    self.postMessage({ preview: { count, folders, filename, bytes } });
  } catch {
    self.postMessage({ error: true });
  }
};
