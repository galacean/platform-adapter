import HTMLMediaElement from './HTMLMediaElement'

export default class HTMLAudioElement extends HTMLMediaElement {
  constructor() {
    super('audio')
  }

  canPlayType(mediaType = '') {
    if (typeof mediaType !== 'string') return '';
    const mime = mediaType.split(';', 1)[0].trim().toLowerCase();
    if (mime === 'audio/wav') return 'maybe';
    return mime === 'audio/mpeg' || mime === 'audio/mp4' ? 'probably' : '';
  }
}
