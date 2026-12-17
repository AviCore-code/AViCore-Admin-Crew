import JSZip from "jszip";
import { fillTemplateXml } from "../../utils/flightExperienceLetter.js";
import templateUrl from "./templates/aoc-flight-experience-letter.docx?url";

// The template's Word parts that can hold a {{TOKEN}}. Only the body has them
// today; the header/footer are filled too so a token added there later works.
const FILLED_PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;

export async function buildLetterDocx(values, { fetchImpl = fetch, url = templateUrl } = {}) {
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`Template not found (${res.status})`);
  const zip = await JSZip.loadAsync(await res.arrayBuffer());
  for (const name of Object.keys(zip.files)) {
    if (!FILLED_PARTS.test(name)) continue;
    zip.file(name, fillTemplateXml(await zip.file(name).async("string"), values));
  }
  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    compression: "DEFLATE"
  });
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
