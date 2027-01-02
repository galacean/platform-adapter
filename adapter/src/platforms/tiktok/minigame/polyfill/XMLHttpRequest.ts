import MiniGameXMLHttpRequest from '../../../../common/minigame/XMLHttpRequest';

export default class XMLHttpRequest extends MiniGameXMLHttpRequest {
  constructor() {
    super(tt);
  }

  protected isTimeout(error: any, message: string) {
    // tt.request reports an invalid or unlisted URL as 21100.
    return error?.errNo !== 21100 && super.isTimeout(error, message);
  }
}
