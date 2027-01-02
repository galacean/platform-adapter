import vm from "node:vm";
import { expect, it, vi } from "vitest";
import alipay from "./alipay.mjs";
import { gameEntry } from "./entry.mjs";
import kuaishou from "./kuaishou.mjs";
import tiktok from "./tiktok.mjs";
import wechat from "./wechat.mjs";

const cases = Object.entries({ wx: wechat, tt: tiktok, my: alipay, ks: kuaishou }).flatMap(([api, platform]) =>
  ["success", "fail"].map((result) => ({ api, platform, result }))
);

it.each(cases)("$api starts the game only on WASM subpackage success ($result)", ({ api, platform, result }) => {
  const loadSubpackage = vi.fn();
  const require = vi.fn();
  const error = vi.fn();
  vm.runInNewContext(gameEntry(platform), { [api]: { loadSubpackage }, require, console: { error } });
  expect(loadSubpackage).toHaveBeenCalledOnce();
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
