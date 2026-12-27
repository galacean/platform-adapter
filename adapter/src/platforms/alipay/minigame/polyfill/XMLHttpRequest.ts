import MiniGameXMLHttpRequest from '../../../../common/minigame/XMLHttpRequest';

export default class XMLHttpRequest extends MiniGameXMLHttpRequest {
  constructor() {
    super(my);
  }

  protected isLocalPath(url: string) {
    return /^https?:\/\/(usr|resource)\//i.test(url) || super.isLocalPath(url);
  }

  protected isTimeout(error: any, message: string) {
    return error?.error === 13 || super.isTimeout(error, message);
  }

  protected requestOptions(headers: Record<string, string>, dataType: string, responseType: string) {
    if (responseType === 'arraybuffer') dataType = 'arraybuffer';
    else if (dataType === 'string') dataType = 'text';
    return { headers, dataType, responseType };
  }
}
