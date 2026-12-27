export default function AudioContext() {
  const api = typeof ks !== 'undefined' ? ks : wx;
  const CandidateNative = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
  const NativeAudioContext = CandidateNative && CandidateNative !== AudioContext ? CandidateNative : undefined;
  const audioContext =
    typeof api.createWebAudioContext === 'function'
      ? api.createWebAudioContext()
      : typeof api.getAudioContext === 'function'
        ? api.getAudioContext()
        : typeof NativeAudioContext === 'function'
          ? new NativeAudioContext()
          : {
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
              decodeAudioData: () => Promise.reject(new Error('WebAudio decodeAudioData is not supported in this Kuaishou runtime')),
            };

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
