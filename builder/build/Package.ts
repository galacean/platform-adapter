type Package = {
  [key: string]: any,
  name: string,
  version: string,
  main?: string,
  browser?: string | Record<string, string | false>,
  umd?: string
}

export default Package;
