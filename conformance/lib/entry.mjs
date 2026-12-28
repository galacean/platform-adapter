// Match the Editor export: WASM files are available only after the subpackage loads.
export function gameEntry(platform) {
  return `${platform.entryApi ?? platform.api}.loadSubpackage({
  name: "wasm",
  success: function () {
    require("./entry");
  },
  fail: function (error) {
    console.error("load wasm failed", error);
  }
});
`;
}
