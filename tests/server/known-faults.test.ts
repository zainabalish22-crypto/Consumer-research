import { beforeAll, describe, expect, it } from "vitest";
import * as oneResponse from "@/app/api/sessions/[id]/route";
import * as attempt from "@/app/api/run/session/[id]/route";
import { sql } from "@/lib/db";
import { anonymiseTable } from "@/lib/tools/anonymise";
import { codebookCsv, participantsCsv, participantsTable } from "@/lib/study/export";
import { spssSyntax } from "@/lib/study/spss";
import { design, factor, q, section, session, study } from "../helpers/study";
import { call, load, published, put, researcher, saveStudy, stored, takePart, type Researcher } from "../helpers/site";

const FREE = { settings: { repeat: "allow" as const, panelParam: "pid", returns: {} } };
let owner: Researcher;
beforeAll(async () => {
  owner = await researcher("owner");
});

/**
 * Faults these tests found in the app, each written as it should work. While the fault is there,
 * the test stops with the given reason, and with no other. Once it is fixed, the test fails and
 * says so: change "fault" to "it", remove the reason, and move it to the file it belongs to. The
 * ones that need a browser are in tests/browser/known-faults.spec.ts.
 */
const fault = (name: string, reason: RegExp, shouldHold: () => unknown) =>
  it(name, async () => {
    const stopped = await Promise.resolve().then(shouldHold).then(() => null, (e: Error) => e.message);
    if (stopped === null) throw new Error("This fault is fixed. Make this an ordinary test (see the note above).");
    expect(stopped).toMatch(reason);
  });

describe("known faults: each passes while the fault is there", () => {
  fault("a study that is not published yet is not sent to visitors", /not to contain 'secret_question'/, async () => {
    const s = study([section("a", [q("single", "secret_question")])]);
    await saveStudy(owner, s);
    const { body } = await load(s.id);
    expect(body.state).toBe("notPublished");
    expect(JSON.stringify(body)).not.toContain("secret_question");
  });

  fault("somebody who takes over 30 minutes can still finish when their quota has filled meanwhile", /expected 'screened' to be 'completed'/, async () => {
    const s = await published(owner, study([section("a", [q("single", "gender")])], { ...FREE, design: design([], [{ id: "1", variable: "gender", value: "1", target: 1 }]) }));
    const slow = await takePart(s.id, { gender: "1" }, "active");
    await sql`update sessions_run set started_at = now() - interval '31 minutes' where id = ${slow.session.id}`;
    await takePart(s.id, { gender: "1" });
    await put({ ...slow.session, answers: { gender: "1" }, status: "completed" }, slow.token);
    expect((await stored(slow.session.id)).status).toBe("completed");
  });

  fault("a participant's page that sends something unreadable gets an answer, not a crash", /convert undefined or null to object/, async () => {
    const s = await published(owner, study([section("a", [q("single", "x")])], FREE));
    const { session: mine, token } = await takePart(s.id, {}, "active");
    expect((await call(null, attempt.PUT, mine.id, { method: "PUT", body: {}, headers: { "x-session-token": token } })).status).toBe(400);
  });

  fault("deleting a response with a made-up id leaves all coding labels alone", /to have a length of 1 but got \+?0/, async () => {
    const s = await published(owner, study([section("a", [q("short", "why")])], FREE));
    await sql`insert into coding_labels (study_id, coder, unit, label) values (${s.id}, 1, 'r1:why', 'positive')`;
    await call(owner, oneResponse.DELETE, "%", { method: "DELETE" });
    expect(await sql`select 1 from coding_labels where study_id = ${s.id}`).toHaveLength(1);
  });

  fault("an open answer that starts like a formula is not a live formula in the spreadsheet", /\[ '=1\+1', '\+1\+1', '-1\+1', '@SUM\(1\)' \] to deeply equal \[\]/, () => {
    const s = study([section("a", [q("short", "why")])]);
    const live = ["=1+1", "+1+1", "-1+1", "@SUM(1)"].filter((why) => participantsCsv(s, [session(s, { answers: { why } })]).split("\r\n")[1].includes(`,${why},`));
    expect(live).toEqual([]);
  });

  fault("the codebook and the SPSS file name only columns that are in the data", /\[ 'order_brand', 'order_brand' \] to deeply equal \[\]/, () => {
    const s = study([section("a", [q("single", "x")])], { design: design([factor("B", "brand", "within", "only")]) });
    const { header } = participantsTable(s, []);
    const named = codebookCsv(s).trim().split("\r\n").slice(1).map((line) => line.split(",")[0]);
    const labelled = spssSyntax(s, "en").split("VARIABLE LABELS\n")[1].split(".\n")[0].split("\n").map((line) => line.trim().split(" ")[0]);
    expect([...named, ...labelled].filter((name) => !header.includes(name))).toEqual([]);
  });

  fault("answers to a question whose variable was renamed later are still in the export", /to contain 'my answer'/, () => {
    const before = study([section("a", [q("short", "why")])]);
    const after = { ...before, version: 2, blocks: before.blocks.map((b) => (b.type === "questions" ? { ...b, questions: [q("short", "reason")] } : b)) };
    expect(participantsCsv(after, [session(before, { answers: { why: "my answer" } })])).toContain("my answer");
  });

  fault("a sentence keeps its full stop when the name before it is replaced", /to deeply equal/, () => {
    expect(anonymiseTable(["text"], [["thanks @noor."]], [], ["text"]).rows).toEqual([["thanks @A001."]]);
  });
});
