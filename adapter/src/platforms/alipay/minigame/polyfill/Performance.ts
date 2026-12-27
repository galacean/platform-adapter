import platformAdapter from "../../../../common/global/PlatformAdapter";
import Performance from "../../../../common/polyfill/Performance";

(function initPerformance() {
  if (typeof (my as any).getPerformance === 'function') {
    const sysInfo = my.getSystemInfoSync();
    const perf = (my as any).getPerformance();
    const initTime = perf.now();

    if (sysInfo && sysInfo.platform === 'devtools') {
      platformAdapter.performance = perf;
    } else {
      const clientPerfAdapter: Performance = {
        now: function() {
          return (perf.now() - initTime) / 1000;
        }
      };
      platformAdapter.performance = clientPerfAdapter;
    }
    return;
  }

  const initTime = Date.now();
  const clientPerfAdapter: Performance = {
    now: function() {
      return Date.now() - initTime;
    }
  };

  platformAdapter.performance = clientPerfAdapter;
})();

export default platformAdapter.performance;
