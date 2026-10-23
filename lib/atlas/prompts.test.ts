import { expect, test } from "vitest";
import { REPORT_LENGTH_BUDGET, buildCompanyPrompt, buildMarketPrompt } from "./prompts";

test("report prompts carry the length budget and citation rules", () => {
  for (const prompt of [
    buildMarketPrompt("pest control", "[1] Source", 1),
    buildCompanyPrompt("Acme", "[1] Source", 1),
  ]) {
    expect(prompt).toContain(REPORT_LENGTH_BUDGET);
    expect(prompt).toContain("Citation rules");
  }
});
