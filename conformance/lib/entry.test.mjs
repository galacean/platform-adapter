import vm from "node:vm";
import { expect, it, vi } from "vitest";
import { gameEntry } from "./entry.mjs";

it.each(["success", "fail"])("starts the game only on WASM subpackage success (%s)", (result) => {
  const loadSubpackage = vi.fn();
  const require = vi.fn();
  const error = vi.fn();
  vm.runInNewContext(gameEntry({ api: "ks" }), { ks: { loadSubpackage }, require, console: { error } });
  const [request] = loadSubpackage.mock.calls[0];
  expect(request.name).toBe("wasm");
  expect(require).not.toHaveBeenCalled();

  const response = result === "success" ? { name: "wasm" } : { code: -1, errorMsg: "offline" };
  request[result](response);
  if (result === "success") expect(require).toHaveBeenCalledWith("./entry");
  else expect(error).toHaveBeenCalledWith("load wasm failed", response);
  request.complete?.(response);
  expect(require).toHaveBeenCalledTimes(result === "success" ? 1 : 0);
});
