/// @ts-nocheck
// @adapter-target @galacean/engine
var _init = function init() {
  var initPromise;
  return function init(wasmBinary) {
    if (!initPromise) {
      initPromise = Promise.resolve().then(function () {
        return window.BASIS({ wasmBinary: wasmBinary });
      }).then(function (module) {
        module.initializeBasis();
        return module.KTX2File;
      }).catch(function (error) {
        initPromise = undefined;
        throw error;
      });
    }
    return initPromise;
  };
};
