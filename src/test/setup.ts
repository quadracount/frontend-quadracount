import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { apolloClient } from "../graphql/client";
import { fakeFetch, resetFakeBff } from "./fakeBff";

// Todo lo que el frontend manda al BFF pasa por este fetch falso
vi.stubGlobal("fetch", fakeFetch);

// jsdom no implementa scrollIntoView ("Ver balances" lo usa)
Element.prototype.scrollIntoView = () => {};

beforeEach(async () => {
  resetFakeBff();
  localStorage.clear();
  await apolloClient.clearStore();
});

afterEach(() => {
  cleanup();
});
