import { expect, test } from "vitest";
import { ARTIFACTS, creditLine, DESCRIPTION_NOTE, GRADE_LABEL, LICENSE_LABEL, localizeArtifact } from "./artifacts";
import { ARTIFACTS_EN } from "./artifacts.en";

const HANGUL = /[가-힣]/;

test("every artifact has an english entry and no extras", () => {
  expect(Object.keys(ARTIFACTS_EN).sort()).toEqual(ARTIFACTS.map((a) => a.id).sort());
});
test("english has no hangul and no empty field", () => {
  for (const [id, en] of Object.entries(ARTIFACTS_EN))
    for (const [k, v] of Object.entries(en)) {
      expect(v.trim(), `${id}.${k}`).not.toBe("");
      expect(v, `${id}.${k}`).not.toMatch(HANGUL);
    }
  for (const v of [...Object.values(LICENSE_LABEL.en), ...Object.values(GRADE_LABEL.en), DESCRIPTION_NOTE.en]) expect(v).not.toMatch(HANGUL);
  for (const a of ARTIFACTS) expect(creditLine(a, "en"), a.id).not.toMatch(HANGUL);
});
test("localizeArtifact keeps korean as is and swaps text for english", () => {
  const a = ARTIFACTS[0];
  expect(localizeArtifact(a, "ko")).toBe(a);
  const en = localizeArtifact(a, "en");
  expect(en.name).toBe(ARTIFACTS_EN[a.id].name);
  expect(en.model).toBe(a.model);
});
test("cast replicas say so in english too", () => {
  for (const a of ARTIFACTS.filter((x) => x.cast)) expect(ARTIFACTS_EN[a.id].material, a.id).toContain("plaster cast");
});
