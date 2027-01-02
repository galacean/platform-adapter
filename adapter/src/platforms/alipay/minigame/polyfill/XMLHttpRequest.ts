import MiniGameXMLHttpRequest from '../../../../common/minigame/XMLHttpRequest';

export default class XMLHttpRequest extends MiniGameXMLHttpRequest {
  // Alipay also represents local files as HTTP(S) URLs.
  static isVirtualFile(url: string) {
    return /^https?:\/\/(usr|resource)\//i.test(url);
  }

  constructor() {
    super(my);
  }

  protected isLocalPath(url: string) {
    return XMLHttpRequest.isVirtualFile(url) || super.isLocalPath(url);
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
