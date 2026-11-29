import {readFile, writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";
import {classify, dates, evidenceState, lessonFor, live, main, read, readBundle, runStatus, sourceSnapshot, update, workflows} from "./monitor.mjs";

const fallback = promise => promise.catch(() => null);
const observe = async promise => ({data:await fallback(promise),at:new Date()});
const validatorModule = async (file, digest) => {
  const script = await read(live + file,"text");
  return createHash("sha256").update(script).digest("hex") === digest ? script : null;
};
const file = new URL("./history.json",import.meta.url);
const previous = JSON.parse(await readFile(file,"utf8"));
const [lessonReading, mainLesson, evidenceReading, mainEvidence, quizBundle, distractors, validator, ...runs] = await Promise.all([
  observe(readBundle(live, "data/briefings.js", "EBM_BRIEFINGS_DATA")),
  fallback(readBundle(main, "data/briefings.js", "EBM_BRIEFINGS_DATA")),
  observe(read(live + "data/pipeline/briefing.json?t=" + Date.now())),
  fallback(read(main + "data/pipeline/briefing.json?t=" + Date.now())),
  fallback(readBundle(live, "data/quiz_sets.js", "EBM_QUIZ_SETS")),
  fallback(validatorModule("clinical_distractors.js","90dd535d183a707e9e10f71062d4410258575affff6345fffae82397c582a47f")),
  fallback(validatorModule("case_quiz.js","cd33875959b0c3129c3edc6d373772593b0c3a0fea66bc804ba0893e28210a47")),
  ...workflows.map(name => runStatus(name,previous.workflowObservedSince?.[name],previous.workflowRuns?.[name]))
]);
const now = new Date();
const lessonDate = dates(lessonReading.at).date;
const evidenceDate = dates(evidenceReading.at).date;
const lessonState = data => data?.rotation_state && Array.isArray(data.briefings) ? (lessonFor(data,lessonDate) ? "ok" : "stale") : null;
const pages = runs[2]?.latest;
const failed = date => pages?.conclusion === "failure" && dates(new Date(pages.updated)).date === date;
const lesson = lessonFor(lessonReading.data,lessonDate);
let quiz = null;
if (lesson && quizBundle?.sets) {
  const sets = quizBundle.sets[lesson.id] ?? [];
  if (Array.isArray(sets)) {
    let quizValid = sets.length ? null : 0;
    if (distractors && validator && sets.length) {
      try {
        const payload = JSON.stringify(JSON.stringify({lesson,sets}));
        quizValid = runInNewContext(`globalThis.window = globalThis;\n${distractors}\n${validator}\nconst payload = JSON.parse(${payload});\npayload.sets.filter(set => CaseQuiz.validateCaseSet(payload.lesson,set)).length;`,{},{
          timeout:2000,contextCodeGeneration:{strings:false,wasm:false}
        });
      } catch (error) { console.warn("Quiz validation unavailable:",error.message); }
    }
    quiz = {lessonId:lesson.id,quizStored:sets.length,quizValid};
  }
}
const sample = {
  lesson:classify(lessonState(lessonReading.data), lessonState(mainLesson), failed(lessonDate)),
  evidence:classify(evidenceState(evidenceReading.data,evidenceDate), evidenceState(mainEvidence,evidenceDate), failed(evidenceDate)),
  observedAt:{lesson:lessonReading.at,evidence:evidenceReading.at},
  quiz, sources:sourceSnapshot(evidenceReading.data,evidenceDate),
  workflows:Object.fromEntries(workflows.map((file,i) => [file,runs[i]?.latest])),
  workflowRuns:Object.fromEntries(workflows.flatMap((file,i) => runs[i] ? [[file,runs[i].runs]] : []))
};
const history = update(previous,sample,now);
await writeFile(file, JSON.stringify(history,null,2) + "\n");
console.log(lessonDate,sample.lesson,evidenceDate,sample.evidence);
