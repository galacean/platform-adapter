/// @ts-nocheck
// @adapter-target @galacean/engine-physics-physx
var PhysXPhysics = /*#__PURE__*/ (function () {
  _proto._loadRuntime = function _loadRuntime(simd) {
    return window.PHYSX();
  };
})();
