import { describe, expect, it } from "vitest";
import { receiptCount } from "./brand";

describe("brand helpers", () => {
  it("counts receipts", () => {
    expect(receiptCount(1)).toBe("1 receipt");
    expect(receiptCount(1277)).toBe("1,277 receipts");
  });
});
