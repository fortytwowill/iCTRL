// Bun's test runner shares module state across test files, so
// @testing-library/react's auto-cleanup only registers in the first file that
// imports it. Register cleanup in a per-file preload instead.
import { afterEach } from "bun:test";
import { cleanup } from "@testing-library/react";

afterEach(cleanup);
