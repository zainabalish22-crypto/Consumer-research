// Writes a small two-sheet sentiment workbook (Arabic and English) to the path given, for testing uploads.
import { writeFileSync } from "node:fs";
import { writeXlsx } from "../src/lib/tools/xlsx.ts";
const out = process.argv[2];
writeFileSync(out, writeXlsx([
  { name: "notes", rows: [["This sheet has notes only"]] },
  { name: "coded", rows: [["text", "label", "account"], ["الخدمة ممتازة", "إيجابي", "acc_1"], ["Terrible wait times", "negative", "acc_2"], ["عادي", "محايد", "acc_3"], ["Loved it", "positive", "acc_1"]] },
]));
