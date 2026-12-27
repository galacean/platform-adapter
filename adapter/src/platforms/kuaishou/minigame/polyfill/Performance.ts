import platformAdapter from "../../../../common/global/PlatformAdapter";
import Performance from "../../../../common/polyfill/Performance";

(function initPerformance() {
  const api = typeof ks !== "undefined" ? ks : wx;
  if (api.getPerformance) {
    const { platform } = api.getSystemInfoSync();
    const perf = api.getPerformance();
    const initTime = perf.now();

    if (platform === 'devtools') {
      platformAdapter.performance = perf;
    } else {
      const clientPerfAdapter: Performance = {
        now: function() {
          return (perf.now() - initTime) / 1000;
        }
      };

      platformAdapter.performance = clientPerfAdapter;
    }
  } else {
    const initTime = Date.now();
    const clientPerfAdapter: Performance = {
      now: function() {
        return Date.now() - initTime;
      }
    };
    platformAdapter.performance = clientPerfAdapter;
  }
})();

export default platformAdapter.performance;
