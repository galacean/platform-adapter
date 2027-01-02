/// @ts-nocheck
// @adapter-target @galacean/engine
var ResourceManager = /*#__PURE__*/ (function () {
  _proto._loadSubpackage = function _loadSubpackage(name, onReady, onError) {
    my.loadSubpackage({
      name: name,
      success: onReady,
      fail: function (error) {
        onError(new Error("load subpackage " + name + " failed: " + (error && (error.errMsg || error.errorMessage))));
      }
    });
  };
})();
