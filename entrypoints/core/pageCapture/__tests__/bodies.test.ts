import { describe, expect, it } from "vitest";

import { PAGE_CAPTURE_MAX_BODY } from "../constants";
import {
  describeRequestBody,
  headerPairs,
  isTextual,
  maskBodyText,
  maskHeaders,
  parseRawHeaders,
  readStreamText,
  REDACTED,
} from "../bodies";
import { BodyState } from "../types";

const streamOf = (chunks: string[], keepOpen = false) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(new TextEncoder().encode(chunk)));
      if (!keepOpen) controller.close();
    },
  });

describe("masking secrets", () => {
  it("masks auth, cookie and token headers and lowercases names", () => {
    expect(
      maskHeaders([
        ["Authorization", "Bearer abc"],
        ["Content-Type", "application/json"],
        ["X-Api-Key", "k"],
        ["x-csrf-token", "t"],
        ["Cookie", "sid=1"],
      ]),
    ).toEqual({
      authorization: REDACTED,
      "content-type": "application/json",
      "x-api-key": REDACTED,
      "x-csrf-token": REDACTED,
      cookie: REDACTED,
    });
  });

  it("masks secret fields of a JSON body at any depth and keeps the rest", () => {
    const text = JSON.stringify({ user: { name: "Ann", password: "p", access_token: "t" }, items: [{ apiKey: "k", id: 1 }] });
    expect(JSON.parse(maskBodyText(text, "application/json"))).toEqual({
      user: { name: "Ann", password: REDACTED, access_token: REDACTED },
      items: [{ apiKey: REDACTED, id: 1 }],
    });
  });

  it("masks a JSON body that was cut short, pair by pair", () => {
    expect(maskBodyText('{"name":"Ann","refreshToken":"abc","list":[1,2', "application/json")).toBe(
      `{"name":"Ann","refreshToken":"${REDACTED}","list":[1,2`,
    );
  });

  it("masks form fields", () => {
    expect(maskBodyText("user=ann&password=secret", "application/x-www-form-urlencoded")).toBe(`user=ann&password=${encodeURIComponent(REDACTED)}`);
  });
});

describe("request bodies", () => {
  it("reads text, forms and JSON, and describes binary bodies without their bytes", () => {
    expect(describeRequestBody(undefined).state).toBe(BodyState.NONE);
    expect(describeRequestBody('{"query":"x"}', "application/json")).toMatchObject({ state: BodyState.DONE, text: '{"query":"x"}' });
    expect(describeRequestBody(new URLSearchParams({ q: "a b" })).text).toBe("q=a+b");
    const form = new FormData();
    form.append("name", "Ann");
    form.append("file", new Blob(["xyz"]), "a.txt");
    expect(JSON.parse(describeRequestBody(form).text ?? "")).toEqual({ name: "Ann", file: "[file a.txt, 3 bytes]" });
    expect(describeRequestBody(new Uint8Array(8))).toMatchObject({ state: BodyState.UNREADABLE, note: "binary, 8 bytes" });
  });

  it("cuts a body longer than the limit and says so", () => {
    const body = describeRequestBody("x".repeat(PAGE_CAPTURE_MAX_BODY + 10));
    expect(body.text).toHaveLength(PAGE_CAPTURE_MAX_BODY);
    expect(body.truncated).toBe(true);
  });
});

describe("helpers", () => {
  it("tells text bodies from binary ones", () => {
    expect(["application/json; charset=utf-8", "text/html", "application/problem+json", undefined].every(isTextual)).toBe(true);
    expect(["image/png", "application/octet-stream", "application/pdf"].some(isTextual)).toBe(false);
  });

  it("reads raw XHR headers and fetch header shapes", () => {
    expect(parseRawHeaders("content-type: application/json\r\nx-id: 7\r\n")).toEqual([
      ["content-type", "application/json"],
      ["x-id", "7"],
    ]);
    expect(headerPairs({ Accept: "x" })).toEqual([["Accept", "x"]]);
    expect(headerPairs([["a", "1"]])).toEqual([["a", "1"]]);
    expect(headerPairs(new Headers({ b: "2" }))).toEqual([["b", "2"]]);
  });

  it("reads a stream to its end", async () => {
    await expect(readStreamText(streamOf(['{"a":', "1}"]), 1000)).resolves.toEqual({ text: '{"a":1}', truncated: false });
  });

  it("keeps a stream that never ends as far as it came", async () => {
    await expect(readStreamText(streamOf(["data: 1\n"], true), 50)).resolves.toEqual({ text: "data: 1\n", truncated: true });
  });
});
