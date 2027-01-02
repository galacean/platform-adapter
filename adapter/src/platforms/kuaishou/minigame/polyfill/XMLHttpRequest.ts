import MiniGameXMLHttpRequest from '../../../../common/minigame/XMLHttpRequest';

export default class XMLHttpRequest extends MiniGameXMLHttpRequest {
  constructor() {
    super(typeof ks !== 'undefined' ? ks : wx);
  }
}
