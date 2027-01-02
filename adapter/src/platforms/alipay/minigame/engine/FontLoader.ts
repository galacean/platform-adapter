/// @ts-nocheck
// @adapter-target @galacean/engine
// Alipay mini-game FontLoader using my.loadFont and my.downloadFile.
var FontLoader = /*#__PURE__*/ function(Loader) {
  var _proto = FontLoader.prototype;
  _proto.load = function load(item, resourceManager) {
    var _this = this;
    return new AssetPromise(function(resolve, reject) {
      resourceManager._request(item.url, _extends({}, item, {
        type: "json"
      })).then(function(data) {
        var fontName = data.fontName, fontUrl = data.fontUrl;
        if (fontUrl) {
          var absoluteUrl = Utils.resolveAbsoluteUrl(item.url, fontUrl);
          var remoteUrl = resourceManager._getRemoteUrl(absoluteUrl);
          _this._registerFont(fontName, remoteUrl).then(function(family) {
            resolve(new Font(resourceManager.engine, family || fontName));
          }).catch(function(e) {
            reject("load font " + fontUrl + " fail: " + (e && e.message || e));
          });
        } else {
          resolve(new Font(resourceManager.engine, fontName));
        }
      }).catch(function(e) {
        reject(e);
      });
    });
  };
  _proto._registerFont = function _registerFont(fontName, fontUrl) {
    return new Promise(function(resolve, reject) {
      var register = function(path) {
        if (typeof my.loadFont !== "function") {
          if (typeof my.loadFontFace === "function") {
            my.loadFontFace({
              family: fontName,
              source: 'url("' + fontUrl + '")',
              global: true,
              success: function() {
                resolve(fontName);
              },
              fail: function(e) {
                reject(new Error("my.loadFontFace failed for " + fontUrl + ": " + (e && (e.errorMessage || e.errMsg) || e)));
              }
            });
            return;
          }
          resolve(fontName);
          return;
        }
        var family = my.loadFont(path);
        if (!family) {
          reject(new Error("my.loadFont returned no family for " + path));
          return;
        }
        var context = my.createCanvas().getContext("2d");
        var sample = "BESbswy 0123 Aa";
        var width = function(font) {
          context.font = font;
          return context.measureText(sample).width;
        };
        var started = Date.now();
        var check = function() {
          var usable = ["monospace", "serif"].some(function(fallback) {
            return width('48px "' + family + '", ' + fallback) !== width("48px " + fallback);
          });
          if (usable || Date.now() - started > 500) {
            resolve(family);
          } else {
            setTimeout(check, 50);
          }
        };
        check();
      };
      if (typeof my.loadFont !== "function") {
        register(fontUrl);
        return;
      }
      if (/^https?:\/\//i.test(fontUrl) && !XMLHttpRequest.isVirtualFile?.(fontUrl)) {
        my.downloadFile({
          url: fontUrl,
          success: function(res) {
            res.apFilePath || res.tempFilePath ? register(res.apFilePath || res.tempFilePath) : reject(new Error("download " + fontUrl + " failed"));
          },
          fail: function(e) {
            reject(new Error("download " + fontUrl + " failed: " + (e && e.errorMessage || e && e.errMsg)));
          }
        });
      } else {
        register(fontUrl);
      }
    });
  };
}(Loader);
