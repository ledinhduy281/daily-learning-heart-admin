import {readFile, writeFile} from "node:fs/promises";
import {classify, dates, evidenceState, lessonFor, live, main, read, readBundle, runStatus, update, workflows} from "./monitor.mjs";

const fallback = promise => promise.catch(() => null);
const [liveLesson, mainLesson, liveEvidence, mainEvidence, ...runs] = await Promise.all([
  fallback(readBundle(live, "data/briefings.js", "EBM_BRIEFINGS_DATA")),
  fallback(readBundle(main, "data/briefings.js", "EBM_BRIEFINGS_DATA")),
  fallback(read(live + "data/pipeline/briefing.json?t=" + Date.now())),
  fallback(read(main + "data/pipeline/briefing.json?t=" + Date.now())),
  ...workflows.map(runStatus)
]);
const now = new Date();
const {date} = dates(now);
const lessonState = data => data?.rotation_state && Array.isArray(data.briefings) ? (lessonFor(data,date) ? "ok" : "stale") : null;
const failed = runs[2]?.conclusion === "failure" && dates(new Date(runs[2].updated)).date === date;
const sample = {
  lesson:classify(lessonState(liveLesson), lessonState(mainLesson), failed),
  evidence:classify(evidenceState(liveEvidence,date), evidenceState(mainEvidence,date), failed),
  workflows:Object.fromEntries(workflows.map((file,i) => [file,runs[i]]))
};
const file = new URL("./history.json",import.meta.url);
const history = update(JSON.parse(await readFile(file,"utf8")),sample,now);
await writeFile(file, JSON.stringify(history,null,2) + "\n");
console.log(date, sample.lesson, sample.evidence);
