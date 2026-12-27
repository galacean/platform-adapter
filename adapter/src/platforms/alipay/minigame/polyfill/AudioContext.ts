function wrapAudioContext(audioContext: any) {
  if (typeof audioContext.decodeAudioData === 'function') {
    const _decodeAudioData = audioContext.decodeAudioData.bind(audioContext);
    audioContext.decodeAudioData = function (arrayBuffer: ArrayBuffer): Promise<any> {
      return new Promise((resolve, reject) => {
        let settled = false;
        const doneResolve = (val: any) => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        };
        const doneReject = (err: any) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        };
        try {
          const ret = _decodeAudioData(arrayBuffer, doneResolve, doneReject);
          if (ret && typeof ret.then === 'function') {
            ret.then(doneResolve, doneReject);
          }
        } catch (err) {
          doneReject(err);
        }
      });
    };
  }

  if (typeof audioContext.createGain === 'function') {
    const _createGain = audioContext.createGain.bind(audioContext);
    audioContext.createGain = function (...args: any[]) {
      const gainNode = _createGain(...args);
      if (gainNode && gainNode.gain && typeof gainNode.gain.setValueAtTime !== 'function') {
        gainNode.gain.setValueAtTime = function (value: number) {
          this.value = value;
        };
      }
      return gainNode;
    };
  }

  return audioContext;
}

export default function AudioContext() {
  if (typeof (my as any).createWebAudioContext === 'function') {
    return wrapAudioContext((my as any).createWebAudioContext());
  }

  if (typeof (my as any).getAudioContext === 'function') {
    const audioContext = (my as any).getAudioContext();
    const sysInfo = my.getSystemInfoSync ? my.getSystemInfoSync() : ({} as any);
    if (sysInfo.platform !== 'devtools') {
      if (!audioContext.state) {
        audioContext.state = 'running';
      }
      if (typeof audioContext.close !== 'function') {
        audioContext.close = function () {
          audioContext.state = 'closed';
          return Promise.resolve();
        };
      }
      if (typeof audioContext.onStateChange !== 'function') {
        audioContext.onStateChange = function (callback: (res: { state: string }) => void) {
          callback({ state: audioContext.state });
        };
      }
      if (typeof audioContext.resume !== 'function') {
        audioContext.resume = function (): Promise<void> {
          return new Promise((resolve) => {
            audioContext.state = 'running';
            audioContext.onStateChange((res: { state: string }) => {
              if (res.state === 'running') {
                resolve();
              }
            });
          });
        };
      }
      if (typeof audioContext.suspend !== 'function') {
        audioContext.suspend = function () {
          audioContext.state = 'suspended';
          return Promise.resolve();
        };
      }
    }
    return wrapAudioContext(audioContext);
  }

  const NativeAudioContext = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
  if (typeof NativeAudioContext === 'function' && NativeAudioContext !== AudioContext) {
    return wrapAudioContext(new NativeAudioContext());
  }

  return {
    state: 'running',
    currentTime: 0,
    destination: {},
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    close: () => Promise.resolve(),
    createGain: () => ({
      gain: {
        value: 1,
        setValueAtTime(value: number) {
          this.value = value;
        },
      },
      connect() {},
      disconnect() {},
    }),
    createBufferSource: () => ({
      buffer: null,
      loop: false,
      connect() {},
      disconnect() {},
      start() {},
      stop() {},
    }),
    decodeAudioData: () => Promise.reject(new Error('WebAudio decodeAudioData is not supported in this Alipay runtime')),
  };
}
