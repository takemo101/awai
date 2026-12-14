import { runAll } from "./run";

const out = document.getElementById("log") as HTMLElement;
const log = (s: string) => {
  out.textContent += `\n${s}`;
};

document.title = "RUNNING";
runAll(log)
  .then(async (report) => {
    const r = await fetch("/__save/results.json", { method: "POST", body: JSON.stringify(report) });
    log(`保存 ${r.status}・${report.cases.length} 件`);
    document.title = "DONE";
  })
  .catch((e: unknown) => {
    log(`ERROR ${e instanceof Error ? `${e.message}\n${e.stack}` : String(e)}`);
    document.title = "ERROR";
  });
