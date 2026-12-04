import { afterEach, expect, it, vi } from "vitest";
import { deleteSave, getSave } from "./saves";

/** Controlled IDB events distinguish request success from transaction commit. */
function database(result: unknown) {
  const request = { result, error: null, onsuccess: null as null | (() => void) };
  const transaction = {
    objectStore: () => ({ delete: () => request, get: () => request }),
    error: null as Error | null,
    oncomplete: null as null | (() => void),
    onabort: null as null | (() => void),
  };
  const close = vi.fn();
  const db = { transaction: vi.fn(() => transaction), close };
  const opening = { result: db, onsuccess: null as null | (() => void) };
  vi.stubGlobal("indexedDB", { open: () => opening });
  return { opening, db, transaction, request, close };
}

afterEach(() => vi.unstubAllGlobals());

it("waits for the transaction to commit even after the request succeeds", async () => {
  const { opening, transaction, request, close } = database(undefined);
  const done = vi.fn();
  const pending = deleteSave("manual").then(done);
  opening.onsuccess!();
  await Promise.resolve();
  request.onsuccess?.();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(done).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  transaction.oncomplete!();
  await pending;
  expect(done).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

it("rejects a transaction rolled back after a successful request", async () => {
  const { opening, transaction, request, close } = database(undefined);
  const pending = deleteSave("manual");
  const rejected = expect(pending).rejects.toThrow("Save transaction aborted");
  opening.onsuccess!();
  await Promise.resolve();
  request.onsuccess?.();
  transaction.onabort!();
  await rejected;
  expect(close).toHaveBeenCalledOnce();
});

it("returns the committed read result and closes the connection", async () => {
  const slot = { name: "manual", data: "saved" };
  const { opening, transaction, close } = database(slot);
  const pending = getSave("manual");
  opening.onsuccess!();
  await Promise.resolve();
  transaction.oncomplete!();
  expect(await pending).toEqual(slot);
  expect(close).toHaveBeenCalledOnce();
});

it("closes the database when creating a transaction fails", async () => {
  const { opening, db, close } = database(undefined);
  db.transaction.mockImplementation(() => {
    throw new Error("Database closed");
  });
  const pending = getSave("manual");
  const rejected = expect(pending).rejects.toThrow("Database closed");
  opening.onsuccess!();
  await rejected;
  expect(close).toHaveBeenCalledOnce();
});
