/// @ts-nocheck
// @adapter-target @galacean/engine
// Engine alpha.68 assumes a worker pool and retains failed initialization attempts.
var AbstractTranscoder = function () {
  var _proto = AbstractTranscoder.prototype;
  _proto.init = function init() {
    var _this = this;
    if (!this._initPromise) {
      this._initPromise = this._initTranscodeWorkerPool().catch(function (error) {
        _this._initPromise = undefined;
        throw error;
      });
    }
    return this._initPromise;
  };
  _proto.destroy = function destroy() {
    if (this._transcodeWorkerPool) this._transcodeWorkerPool.destroy();
  };
}();
